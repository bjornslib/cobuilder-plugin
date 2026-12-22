import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId, Extension, Storage, Tx } from "@earendil-works/pi-durable";
import { createRegistry, Harness } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { createBoard, readSavedThreads } from "@howaboua/pi-durable-board";
import { executeBoardCall, quoteBlock, type CallOutcome } from "./board_calls.ts";
import { bridgeModel } from "./bridge_model.ts";
import type {
	BoardArgs,
	BoardFamilyHost,
	BoardPostRow,
	BridgeResult,
	OpenBoardFamilyHost,
} from "./board_family_contract.ts";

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

type Seat = {
	conversationId: ConversationId;
	agentName: string | undefined;
	/** `last_read_message_id`, one per thread id: a read of one thread says nothing about another. */
	lastRead: Map<string, string>;
};

type HostState = {
	storage: Storage;
	harness: Harness;
	board: Board;
	orchestratorId: ConversationId;
	budgetMs: number;
	seats: Map<string, Seat>;
};

/** Open the host: the board, the orchestrator, and one enrolled seat per lead id. */
export const openBoardFamilyHost = (async (o) => {
	const storage = await openNodeSqliteStorage(o.storeFile);
	const board = createBoard({ summary: false });
	const registry = createRegistry();
	registry.install(board.extension);
	const bridge = bridgeModel();
	const harness = await Harness.open(storage, { models: bridge.models, registry }, BACKGROUND_CONTEXT);
	board.bind(harness, storage);
	const root = await harness.root(BACKGROUND_CONTEXT, {
		agent: { model: MODEL, extensions: [board.extension], instructions: ORCHESTRATOR_INSTRUCTIONS },
	});
	harness.resume();
	const seats = new Map<string, Seat>();
	for (const leadId of o.leadIds) {
		const created = await harness.createConversation({
			ownership: { kind: "ownerless" },
			agent: { model: MODEL, extensions: [board.extension], instructions: SEAT_INSTRUCTIONS },
		}, BACKGROUND_CONTEXT);
		await harness.commit(
			(tx) => board.enrol(tx, { conversationId: created.id, anchorConversationId: root.id }),
			BACKGROUND_CONTEXT,
		);
		seats.set(leadId, { conversationId: created.id, agentName: undefined, lastRead: new Map() });
	}
	const state: HostState = { storage, harness, board, orchestratorId: root.id, budgetMs: o.budgetMs ?? DEFAULT_BUDGET_MS, seats };
	return {
		/** The system prompt of every model request, for the record's Board hooks fact. */
		systemPrompts: bridge.systemPrompts,
		callBoard: (leadId: string, dialogId: string, args: BoardArgs) => callBoard(state, leadId, dialogId, args),
		callAsOrchestrator: (dialogId: string, args: BoardArgs) => callAsOrchestrator(state, dialogId, args),
		markLeadReported: async () => {},
		orchestratorInputs: async (): Promise<string[]> => [],
		boardPosts: () => boardPosts(state),
		close: async () => {
			await harness.close(BACKGROUND_CONTEXT);
			board.unbind(harness);
			await storage.close(BACKGROUND_CONTEXT);
		},
	};
}) satisfies OpenBoardFamilyHost;

/** One refusal check, then one seat call. A refusal, a failed turn, and a Board error are all `ok: false`. */
async function callBoard(state: HostState, leadId: string, dialogId: string, args: BoardArgs): Promise<BridgeResult> {
	const seat = state.seats.get(leadId);
	if (seat === undefined) return { v: 1, ok: false, reason: `unknown seat "${leadId}"` };
	const refusal = await refuseReason(state, seat, leadId, dialogId, args);
	if (refusal !== undefined) return { v: 1, ok: false, reason: refusal };
	const outcome = await executeSeatCall(state, seat, dialogId, args);
	if (!outcome.ok) return { v: 1, ok: false, reason: outcome.reason };
	const unread = READ_ACTIONS[args.action ?? "help"] === true
		? await unreadAndMark(state, seat, shownThreadIds(args, outcome.text))
		: undefined;
	return { v: 1, ok: true, text: quoteBlock(leadId, args, outcome.text, unread) };
}

/** The orchestrator's own `board` call. The seat refusal rules do not apply to it. */
async function callAsOrchestrator(state: HostState, dialogId: string, args: BoardArgs): Promise<BridgeResult> {
	const target = { harness: state.harness, conversationId: state.orchestratorId, budgetMs: state.budgetMs };
	const outcome = await executeBoardCall(target, dialogId, args);
	if (!outcome.ok) return { v: 1, ok: false, reason: outcome.reason };
	return { v: 1, ok: true, text: quoteBlock("orchestrator", args, outcome.text) };
}

function executeSeatCall(state: HostState, seat: Seat, requestId: string, args: BoardArgs): Promise<CallOutcome> {
	const target = { harness: state.harness, conversationId: seat.conversationId, budgetMs: state.budgetMs };
	return executeBoardCall(target, requestId, args);
}

/** The refusal rules of `contracts.md`, checked before the seat makes the call. */
async function refuseReason(state: HostState, seat: Seat, leadId: string, dialogId: string, args: BoardArgs): Promise<string | undefined> {
	const action = args.action ?? "help";
	if (ALLOWED_ACTIONS[action] !== true) return `action "${action}" is refused for a seat`;
	if (args.board_id !== undefined) return "board_id is refused for a seat";
	if (typeof args.text === "string" && [...args.text].length > MAX_TEXT_CHARS) return `post text over ${MAX_TEXT_CHARS} characters is refused`;
	if (args.target_agent !== undefined) {
		const own = await seatAddress(state, seat, leadId, `${dialogId}:address`);
		if (args.target_agent !== own) return `target_agent "${args.target_agent}" is not the seat's own address`;
	}
	return undefined;
}

/** The seat's board address. Board assigns it at enrolment; one `help` call of the seat names it. */
async function seatAddress(state: HostState, seat: Seat, leadId: string, requestId: string): Promise<string> {
	if (seat.agentName !== undefined) return seat.agentName;
	const outcome = await executeSeatCall(state, seat, requestId, { action: "help" });
	const details = outcome.ok ? outcome.details : undefined;
	const name = typeof details === "object" && details !== null && "agent_name" in details ? details["agent_name"] : undefined;
	if (typeof name !== "string") throw new Error(`seat ${leadId}: no agent_name in the help result`);
	seat.agentName = name;
	return name;
}

/** The threads a read result shows: the one of `read_thread`, or the ones on the `list_threads` page. */
function shownThreadIds(args: BoardArgs, resultText: string): string[] {
	if (args.action === "read_thread") return [args.thread_id!];
	const page = JSON.parse(resultText) as { results: { thread_id: string }[] };
	return page.results.map((row) => row.thread_id);
}

/** The unread posts of a seat in the shown threads, then each thread's marker moves to its newest post. */
async function unreadAndMark(state: HostState, seat: Seat, threadIds: string[]): Promise<number> {
	const threads = await readSavedThreads(state.storage, state.orchestratorId, BACKGROUND_CONTEXT);
	let unread = 0;
	for (const { threadId, posts } of threads) {
		if (!threadIds.includes(threadId) || posts.length === 0) continue;
		const lastRead = seat.lastRead.get(threadId);
		// No marker gives -1 here, so every post of the thread counts.
		unread += posts.length - 1 - posts.findIndex((post) => post.messageId === lastRead);
		seat.lastRead.set(threadId, posts.at(-1)!.messageId);
	}
	return unread;
}

/** The host's store read of the board: every saved post with its seat address as author. */
async function boardPosts(state: HostState): Promise<BoardPostRow[]> {
	const threads = await readSavedThreads(state.storage, state.orchestratorId, BACKGROUND_CONTEXT);
	return threads.flatMap((thread) => thread.posts.map((post) => ({ threadId: thread.threadId, author: post.author, text: post.text })));
}
