import { randomUUID } from "node:crypto";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId, Extension, Storage, Tx } from "@earendil-works/pi-durable";
import { createRegistry, Harness } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { createBoard } from "@howaboua/pi-durable-board";
import { executeBoardCall, quoteBlock, type CallOutcome } from "./board_calls.ts";
import { boardPosts, openSeats, type Seat, unreadAndMark } from "./board_seats.ts";
import { bridgeModel } from "./bridge_model.ts";
import type {
	BoardArgs,
	BoardFamilyHost,
	BridgeResult,
	OpenBoardFamilyHost,
} from "./board_family_contract.ts";
import { notifyOrchestrator, orchestratorInputs, withPendingOutcomes } from "./seat_calls/pending_outcomes.ts";
import { seatCallQueue, type SeatCallQueue } from "./seat_calls/seat_call_queue.ts";
import { cancelOpenTurns, type SeatCallStore, seatCallStore } from "./seat_calls/seat_call_store.ts";

const MODEL = { provider: "faux", modelId: "bridge" } as const;
const ORCHESTRATOR_INSTRUCTIONS =
	"You are the orchestrator of the board family. An input line that starts with BOARD_CALL holds one board call as JSON. Make that call and nothing else.";
const SEAT_INSTRUCTIONS =
	"You are a board seat. An input line that starts with BOARD_CALL holds one board call as JSON. Make that call and nothing else.";

/** The seat actions of `contracts.md`. The refused actions stay out of this table, so one check draws every refusal. */
const ALLOWED_ACTIONS: Record<string, true> = {
	get_channels: true, list_threads: true, read_thread: true, read_post: true, search_posts: true,
	post: true, reply: true, subscribe: true, unsubscribe: true, help: true,
};
const READ_ACTIONS: Record<string, true> = { read_thread: true, list_threads: true };
const MAX_TEXT_CHARS = 8000;
const DEFAULT_BUDGET_MS = 90_000;

/** The parts of the Board component the host uses. Board names no component type; this is the host's contract. */
type Board = {
	extension: Extension;
	bind(harness: Harness, storage: Storage): void;
	unbind(harness: Harness): void;
	enrol(tx: Tx, input: { conversationId: ConversationId; anchorConversationId: ConversationId }): Promise<unknown>;
};

type HostState = {
	storage: Storage;
	harness: Harness;
	orchestratorId: ConversationId;
	budgetMs: number;
	seats: Map<string, Seat>;
	queue: SeatCallQueue;
	store: SeatCallStore;
};

/**
 * Open the host: the board, the orchestrator, and one enrolled seat per lead id.
 * The restart write and the cancel of open seat turns come before scheduling starts.
 * The orchestrator gets its `board-pending` inputs before the host resolves.
 */
export const openBoardFamilyHost = (async (o) => {
	const storage = await openNodeSqliteStorage(o.storeFile);
	const board = createBoard({ summary: false });
	const registry = createRegistry();
	registry.install(board.extension);
	let queue: SeatCallQueue | undefined;
	const bridge = bridgeModel((requestId) => queue!.beforeCommit(requestId));
	const harness = await Harness.open(storage, { models: bridge.models, registry }, BACKGROUND_CONTEXT);
	board.bind(harness, storage);
	const store = seatCallStore(harness);
	await store.restartWrite();
	const root = await harness.root(BACKGROUND_CONTEXT, {
		agent: { model: MODEL, extensions: [board.extension], instructions: ORCHESTRATOR_INSTRUCTIONS },
	});
	const seats = await openSeats({
		harness,
		leadIds: o.leadIds,
		agent: { model: MODEL, extensions: [board.extension], instructions: SEAT_INSTRUCTIONS },
		enrol: (tx, conversationId) => board.enrol(tx, { conversationId, anchorConversationId: root.id }),
	});
	await cancelOpenTurns(harness, [...seats.values()].map((seat) => seat.conversationId));
	const budgetMs = o.budgetMs ?? DEFAULT_BUDGET_MS;
	queue = seatCallQueue({ store, budgetMs, at: o.at });
	harness.resume();
	// Before the first seat call: a lookup inside one would wait outside its budget and its stored state.
	await Promise.all([...seats].map(async ([leadId, seat]) => (seat.agentName = await seatAddress(harness, leadId, seat))));
	const state: HostState = { storage, harness, orchestratorId: root.id, budgetMs, seats, queue, store };
	await notifyOrchestrator({ ...state, at: o.at });
	return {
		/** The system prompt of every model request, for the record's Board hooks fact. */
		systemPrompts: bridge.systemPrompts,
		callBoard: (leadId: string, dialogId: string, args: BoardArgs) => callBoard(state, leadId, dialogId, args),
		callAsOrchestrator: (dialogId: string, args: BoardArgs) => callAsOrchestrator(state, dialogId, args),
		markLeadReported: (leadId: string, requestIds: string[]) => store.markOutcomes(leadId, requestIds, "lead_reported"),
		orchestratorInputs: () => orchestratorInputs(state),
		boardPosts: () => boardPosts(state),
		seatCalls: store.calls,
		pendingOutcomes: store.pendingOutcomes,
		close: async () => {
			await harness.close(BACKGROUND_CONTEXT);
			board.unbind(harness);
			await storage.close(BACKGROUND_CONTEXT);
		},
	};
}) satisfies OpenBoardFamilyHost;

/** One answer to a lead: the result of its call, and the outcomes it did not get yet. */
async function callBoard(state: HostState, leadId: string, dialogId: string, args: BoardArgs): Promise<BridgeResult> {
	const seat = state.seats.get(leadId);
	if (seat === undefined) return { v: 1, ok: false, reason: `unknown seat "${leadId}"` };
	return withPendingOutcomes(state.store, leadId, await seatCall(state, leadId, seat, dialogId, args));
}

/** One refusal check, then one queued seat call. A refusal, a failed turn, and a Board error are all `ok: false`. */
async function seatCall(state: HostState, leadId: string, seat: Seat, dialogId: string, args: BoardArgs): Promise<BridgeResult> {
	const refusal = refuseReason(seat, args);
	if (refusal !== undefined) return { v: 1, ok: false, reason: refusal };
	return state.queue.call(leadId, dialogId, args, async () => {
		const outcome = await executeSeatCall(state, seat, dialogId, args);
		if (!outcome.ok) return { v: 1, ok: false, reason: outcome.reason };
		const unread = READ_ACTIONS[args.action ?? "help"] === true ? await unreadAndMark(state, seat, args, outcome.text) : undefined;
		return { v: 1, ok: true, text: quoteBlock(leadId, args, outcome.text, unread) };
	});
}

/** The orchestrator's own `board` call. The seat refusal rules do not apply to it. */
async function callAsOrchestrator(state: HostState, dialogId: string, args: BoardArgs): Promise<BridgeResult> {
	const target = { harness: state.harness, conversationId: state.orchestratorId, budgetMs: state.budgetMs };
	const outcome = await executeBoardCall(target, dialogId, args);
	if (!outcome.ok) return { v: 1, ok: false, reason: outcome.reason };
	return { v: 1, ok: true, text: quoteBlock("orchestrator", args, outcome.text) };
}

function executeSeatCall(state: HostState, seat: Seat, requestId: string, args: BoardArgs): Promise<CallOutcome> {
	// No budget here: the turn ends on its own, and the queue bounds the answer.
	const target = { harness: state.harness, conversationId: seat.conversationId };
	return executeBoardCall(target, requestId, args);
}

/** The refusal rules of `contracts.md`, checked before the seat makes the call. */
function refuseReason(seat: Seat, args: BoardArgs): string | undefined {
	const action = args.action ?? "help";
	if (ALLOWED_ACTIONS[action] !== true) return `action "${action}" is refused for a seat`;
	if (args.board_id !== undefined) return "board_id is refused for a seat";
	if (typeof args.text === "string" && [...args.text].length > MAX_TEXT_CHARS) return `post text over ${MAX_TEXT_CHARS} characters is refused`;
	if (args.target_agent !== undefined && args.target_agent !== seat.agentName) {
		return `target_agent "${args.target_agent}" is not the seat's own address`;
	}
	return undefined;
}

/** The seat's board address. Board assigns it at enrolment; one `help` call of the seat names it. */
async function seatAddress(harness: Harness, leadId: string, seat: Seat): Promise<string> {
	// A fresh request id: Durable answers a repeated one with the submission of an earlier host.
	const outcome = await executeBoardCall({ harness, conversationId: seat.conversationId }, `seat-address:${randomUUID()}`, { action: "help" });
	const details = outcome.ok ? outcome.details : undefined;
	const name = typeof details === "object" && details !== null && "agent_name" in details ? details["agent_name"] : undefined;
	if (typeof name !== "string") throw new Error(`seat ${leadId}: no agent_name in the help result`);
	return name;
}
