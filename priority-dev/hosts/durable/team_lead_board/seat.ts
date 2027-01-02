import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { type ConversationId, defineDoc, type Extension, type Harness, type Storage, type Transaction } from "@earendil-works/pi-durable";
import { type createBoard, readSavedThreads } from "@howaboua/pi-durable-board";
import { BLOCKER_MARK, BOARD_CALL, SEAT_MODEL } from "./bridge_model.ts";
import type { BoardArgs } from "./team_lead_board_contract.ts";

const SEAT_INSTRUCTIONS = "You are the board seat of a team lead. An input that starts with BOARD_CALL holds one board call as JSON. Make that call and nothing else.";

/** The seat of each team lead id, so a later start keeps its seat and its board address. `lastRead` is a message id for each thread id. */
const Seats = defineDoc<{ seats: Record<string, { conversationId: ConversationId; lastRead: Record<string, string> }> }>({
	kind: "priority.team_lead_seats",
	version: 1,
	scope: "session",
	initial: () => ({ seats: {} }),
	checkpointWhen: () => false,
});

export type SeatDeps = {
	harness: Harness;
	storage: Storage;
	board: ReturnType<typeof createBoard>;
	extension: Extension;
	orchestratorId: ConversationId;
	leadOwner?(childId: string): string | undefined;
};

const ownerAnchor = (d: SeatDeps, childId: string): ConversationId => {
	const owner = d.leadOwner?.(childId);
	return owner === undefined ? d.orchestratorId : (Number(owner) as ConversationId);
};

/** The seat of a team lead that the store already holds. */
export async function storedSeat(d: SeatDeps, childId: string): Promise<ConversationId | undefined> {
	return (await d.harness.snapshot(Seats, BACKGROUND_CONTEXT))?.seats[childId]?.conversationId;
}

/** The stored seat of a team lead. A new one is enrolled in the board family of the orchestrator before its first input. */
export async function seatOf(d: SeatDeps, childId: string): Promise<ConversationId> {
	const saved = await storedSeat(d, childId);
	if (saved !== undefined) return saved;
	const agent = { model: SEAT_MODEL, extensions: [d.extension], instructions: SEAT_INSTRUCTIONS };
	const { id } = await d.harness.createConversation({ ownership: { kind: "ownerless" }, agent }, BACKGROUND_CONTEXT);
	await d.harness.commit(async (tx) => {
		const wanted = ownerAnchor(d, childId);
		const anchorConversationId = (await tx.conversation(wanted)) !== undefined ? wanted : d.orchestratorId;
		await d.board.enrol(tx, { conversationId: id, anchorConversationId });
		(await tx.doc(Seats)).seats[childId] = { conversationId: id, lastRead: {} };
	}, BACKGROUND_CONTEXT);
	return id;
}

/** The conversation of each stored seat. */
export async function seatConversations(harness: Harness): Promise<ConversationId[]> {
	return Object.values((await harness.snapshot(Seats, BACKGROUND_CONTEXT))?.seats ?? {}).map((seat) => seat.conversationId);
}

export type SeatResult = { ok: true; text: string; details: unknown } | { ok: false; reason: string };

export type SeatTurn = {
	/** Gets the wait for the seat to be idle, so that the caller can leave that time out. */
	waits?: (free: Promise<unknown>) => Promise<void>;
	/** True for the post of `raise_blocker`. Its tool call then tells the board that it raises a blocker. */
	blocker?: boolean;
};

/** Make one `board` call in a seat, and answer with the tool result of this submission only. */
export async function runSeatCall(harness: Harness, seat: ConversationId, requestId: string, args: BoardArgs, turn: SeatTurn = {}): Promise<SeatResult> {
	const conversation = await harness.conversation(seat, BACKGROUND_CONTEXT);
	if (conversation === undefined) return { ok: false, reason: "the seat does not exist" };
	await turn.waits?.(conversation.waitForIdle(BACKGROUND_CONTEXT));
	const content = BOARD_CALL + (turn.blocker ? BLOCKER_MARK : "") + JSON.stringify(args);
	const submission = await conversation.submit({ type: "input", content, requestId, whenBusy: "followUp" }, BACKGROUND_CONTEXT);
	const record = await submission.wait(BACKGROUND_CONTEXT);
	if (record.status !== "done" || record.type !== "input") return { ok: false, reason: `the seat turn failed: ${record.status === "unanswered" ? record.reason : record.status}` };
	const view = await conversation.context(BACKGROUND_CONTEXT);
	const from = view.entries.findIndex((entry) => entry.id === record.entry);
	const to = view.entries.findIndex((entry) => entry.id === record.answer);
	const own = from === -1 || to === -1 ? [] : view.contributions.slice(from + 1, to).flat();
	const result = own.find((message) => message.role === "toolResult" && message.toolName === "board");
	if (result?.role !== "toolResult") return { ok: false, reason: "the seat answered with no board result" };
	const text = result.content.map((block) => (block.type === "text" ? block.text : "")).join("");
	return result.isError ? { ok: false, reason: text } : { ok: true, text, details: result.details };
}

/** The unread posts in the threads that a `read_thread` or `list_threads` result shows. The mark of each moves to its newest post. */
export async function unreadAndMark(d: SeatDeps, childId: string, args: BoardArgs, resultText: string): Promise<number> {
	const shown =
		args.action === "read_thread" ? [args["thread_id"]] : (JSON.parse(resultText) as { results: { thread_id: string }[] }).results.map((row) => row.thread_id);
	const wanted = ownerAnchor(d, childId);
	const anchor = (await d.harness.conversation(wanted, BACKGROUND_CONTEXT)) !== undefined ? wanted : d.orchestratorId;
	const threads = (await readSavedThreads(d.storage, anchor, BACKGROUND_CONTEXT)).filter((thread) => shown.includes(thread.threadId) && thread.posts.length > 0);
	return d.harness.commit(async (tx) => {
		const { lastRead } = (await tx.doc(Seats)).seats[childId]!;
		let unread = 0;
		for (const { threadId, posts } of threads) {
			// No mark gives -1 here, so each post of the thread counts.
			unread += posts.length - 1 - posts.findIndex((post) => post.messageId === lastRead[threadId]);
			lastRead[threadId] = posts.at(-1)!.messageId;
		}
		return unread;
	}, BACKGROUND_CONTEXT);
}

/** The address of each member of a board. Board keeps this document and does not export it; this reads it and never writes it. */
const BoardMembers = defineDoc<{ members: Record<string, { agentName: string }>; ownerFolders: Record<string, string> }>({
	kind: "howaboua.agents.board.members",
	version: 1,
	scope: "session",
	initial: () => ({ members: {}, ownerFolders: {} }),
	checkpointWhen: () => false,
});

/** The ids of the team leads whose seats have one of these board addresses. */
export async function leadsAt(tx: Transaction, addresses: string[]): Promise<string[]> {
	const { members } = await tx.doc(BoardMembers);
	return Object.entries((await tx.doc(Seats)).seats)
		.filter(([, seat]) => addresses.includes(members[String(seat.conversationId)]?.agentName ?? ""))
		.map(([childId]) => childId);
}

/** The id of the team lead of each board address that a seat has. */
export async function leadAddresses(harness: Harness): Promise<Map<string, string>> {
	const members = (await harness.snapshot(BoardMembers, BACKGROUND_CONTEXT))?.members ?? {};
	const seats = (await harness.snapshot(Seats, BACKGROUND_CONTEXT))?.seats ?? {};
	return new Map(
		Object.entries(seats).flatMap(([childId, seat]) => {
			const address = members[String(seat.conversationId)]?.agentName;
			return address === undefined ? [] : [[address, childId] as const];
		}),
	);
}

/** The id of the team lead whose seat this conversation is, when it is one. */
export async function leadOfSeat(tx: Transaction, conversationId: ConversationId): Promise<string | undefined> {
	return Object.entries((await tx.doc(Seats)).seats).find(([, seat]) => seat.conversationId === conversationId)?.[0];
}
