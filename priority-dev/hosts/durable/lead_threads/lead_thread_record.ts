// What the board does not hold about a lead thread: which thread is that of each team lead, which of its posts is a stop, and which
// post continues the post before it. The view of a lead conversation reads it.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, type Harness, type Transaction } from "@earendil-works/pi-durable";

/** `stop`: the leaf of the stop that the host posted. `steer`: the id of the steer. `more`: the text goes on from the post before. */
export type PostMark = { stop: string } | { steer: string } | { more: true };

/** `marks` is keyed by message id. A post with no mark is one whole message or report. */
export type LeadThreadRecord = { threadId: string; marks: Record<string, PostMark> };

const LeadThreadRecords = defineDoc<{ leads: Record<string, LeadThreadRecord> }>({
	kind: "priority.lead_threads",
	version: 1,
	scope: "session",
	initial: () => ({ leads: {} }),
	checkpointWhen: () => false,
});

export async function keepThread(tx: Transaction, childId: string, threadId: string): Promise<void> {
	(await tx.doc(LeadThreadRecords)).leads[childId] ??= { threadId, marks: {} };
}

export async function markPost(tx: Transaction, childId: string, messageId: string, mark: PostMark): Promise<void> {
	const record = (await tx.doc(LeadThreadRecords)).leads[childId];
	if (record === undefined) throw new Error(`Team lead ${childId} has no lead thread record`);
	record.marks[messageId] = mark;
}

/** The record of each team lead that has a thread, by childId. */
export async function leadThreadRecords(harness: Harness): Promise<Readonly<Record<string, LeadThreadRecord>>> {
	return (await harness.snapshot(LeadThreadRecords, BACKGROUND_CONTEXT))?.leads ?? {};
}
