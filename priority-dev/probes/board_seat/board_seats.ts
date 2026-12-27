import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { type ConversationId, defineDoc, type Harness, type Storage, type Tx } from "@earendil-works/pi-durable";
import { readSavedThreads } from "@howaboua/pi-durable-board";
import type { BoardArgs, BoardPostRow } from "./board_family_contract.ts";

/** The conversation of each lead's seat, so a restarted lead keeps its seat and its board address. */
export const SeatDoc = defineDoc<{ seats: Record<string, ConversationId> }>({
	kind: "board.seats",
	version: 1,
	scope: "session",
	initial: () => ({ seats: {} }),
	checkpointWhen: () => false,
});

export type Seat = {
	conversationId: ConversationId;
	/** Set when the host opens. */
	agentName: string | undefined;
	/** `last_read_message_id`, one per thread id: a read of one thread says nothing about another. */
	lastRead: Map<string, string>;
};

type SeatSetup = {
	harness: Harness;
	leadIds: string[];
	agent: NonNullable<Parameters<Harness["createConversation"]>[0]["agent"]>;
	enrol(tx: Tx, conversationId: ConversationId): Promise<unknown>;
};

/** One enrolled seat per lead id: the stored one, or a new one. */
export async function openSeats({ harness, leadIds, agent, enrol }: SeatSetup): Promise<Map<string, Seat>> {
	const saved = (await harness.snapshot(SeatDoc, BACKGROUND_CONTEXT))?.seats ?? {};
	const seats = new Map<string, Seat>();
	for (const leadId of leadIds) {
		let conversationId = saved[leadId];
		if (conversationId === undefined) {
			const { id } = await harness.createConversation({ ownership: { kind: "ownerless" }, agent }, BACKGROUND_CONTEXT);
			await harness.commit(async (tx) => {
				await enrol(tx, id);
				(await tx.doc(SeatDoc)).seats[leadId] = id;
			}, BACKGROUND_CONTEXT);
			conversationId = id;
		}
		seats.set(leadId, { conversationId, agentName: undefined, lastRead: new Map() });
	}
	return seats;
}

/** The threads a read result shows: the one of `read_thread`, or the ones on the `list_threads` page. */
function shownThreadIds(args: BoardArgs, resultText: string): string[] {
	if (args.action === "read_thread") return [args.thread_id!];
	const page = JSON.parse(resultText) as { results: { thread_id: string }[] };
	return page.results.map((row) => row.thread_id);
}

type BoardRead = { storage: Storage; orchestratorId: ConversationId };

/** The unread posts of a seat in the shown threads, then each thread's marker moves to its newest post. */
export async function unreadAndMark(board: BoardRead, seat: Seat, args: BoardArgs, resultText: string): Promise<number> {
	const threadIds = shownThreadIds(args, resultText);
	const threads = await readSavedThreads(board.storage, board.orchestratorId, BACKGROUND_CONTEXT);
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
export async function boardPosts(board: BoardRead): Promise<BoardPostRow[]> {
	const threads = await readSavedThreads(board.storage, board.orchestratorId, BACKGROUND_CONTEXT);
	return threads.flatMap((thread) => thread.posts.map((post) => ({ threadId: thread.threadId, author: post.author, text: post.text })));
}
