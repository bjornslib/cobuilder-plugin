import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, type Harness, type Transaction } from "@earendil-works/pi-durable";

/** One send that went through the Agent board: a steer to a team lead, or a post. `by` is the engineer when he pressed it. */
export type BoardSend = { at: number; kind: "board-steer" | "board-post"; childId?: string; text: string; by: "host" | "engineer" };

/** A day report looks back one week, so an older send is never read again. */
const KEPT_MS = 8 * 24 * 60 * 60 * 1000;

const BoardSends = defineDoc<{ sends: BoardSend[] }>({
	kind: "priority.board_sends",
	version: 1,
	scope: "session",
	initial: () => ({ sends: [] }),
	checkpointWhen: () => false,
});

/** Records a send in the commit that marks it as sent. */
export async function addBoardSend(tx: Transaction, send: BoardSend): Promise<void> {
	const doc = await tx.doc(BoardSends);
	if (doc.sends[0] && doc.sends[0].at < send.at - KEPT_MS) doc.sends = doc.sends.filter((kept) => kept.at >= send.at - KEPT_MS);
	doc.sends.push(send);
}

export async function boardSendsOf(harness: Harness): Promise<BoardSend[]> {
	return (await harness.snapshot(BoardSends, BACKGROUND_CONTEXT))?.sends ?? [];
}
