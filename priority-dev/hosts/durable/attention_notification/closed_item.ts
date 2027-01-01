// The record of a closed attention item: the item, one reason, who closed it, the time, and the answer or the fact.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDocFamily, type Harness, type Transaction } from "@earendil-works/pi-durable";
import { liveValues } from "../waiting_work_report/waiting_work_report.ts";
import { type AttentionItem, findAttention, retireAttention } from "./attention_item.ts";

export type ClosingReason = "allowed" | "denied" | "answered" | "withdrawn" | "overtaken" | "team lead ended" | "taken down";

export type Closing = { reason: ClosingReason; by: "engineer" | "host"; closedAt: number; answer: string };

export type ClosedItem = Closing & { item: AttentionItem };

const CLOSED_ITEM_KIND = "priority.closed_item";

/** One record for each item that opened, keyed by its action hash and its number: a post that is held again is a new item. */
const ClosedItems = defineDocFamily<Partial<ClosedItem>, Partial<ClosedItem>>({
	kind: CLOSED_ITEM_KIND,
	version: 1,
	family: true,
	scope: "session",
	initial: (seed) => seed,
	checkpointWhen: () => false,
});

/**
 * Write the record of the open item `item` and retire it, in the commit of the caller. `item` is read before the commit. Null: the item has its
 * record already, and nothing changes. With no `item` there is nothing to record, so the action hash is only retired.
 */
export async function closeItemIn(tx: Transaction, actionHash: string, item: Readonly<AttentionItem> | undefined, closing: Closing): Promise<ClosedItem | null> {
	if (item === undefined) {
		await retireAttention(tx, actionHash);
		return null;
	}
	const copy = JSON.parse(JSON.stringify(item)) as AttentionItem;
	const record = await tx.doc(ClosedItems, `${actionHash}#${item.number ?? 0}`, { item: copy });
	if (record.reason !== undefined) return null;
	Object.assign(record, closing);
	await retireAttention(tx, actionHash);
	return { item: copy, ...closing };
}

/** Close the open item of an action hash. Null when none is open: nothing is then written. */
export async function closeItem(harness: Harness, actionHash: string, closing: Closing): Promise<ClosedItem | null> {
	const item = await findAttention(harness, actionHash);
	if (item === undefined) return null;
	return harness.commit((tx) => closeItemIn(tx, actionHash, item, closing), BACKGROUND_CONTEXT);
}

/** Every closed record of a store, also with no host. */
export function listClosedItems(storeFile: string): ClosedItem[] {
	return liveValues(storeFile, [CLOSED_ITEM_KIND]).get(CLOSED_ITEM_KIND) as ClosedItem[];
}
