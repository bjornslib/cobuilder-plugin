// The pinned contract of attention_notification/closed_item.ts (slice 21).
//
// `closeItem(harness, actionHash, { reason, by, closedAt, answer })` writes the record of the open item and retires it in one commit, and gives the
// record. With no open item of `actionHash` it writes nothing and gives null, so the first reason of an item stays. An action hash can open again
// (a post that is held again), and its next close is one more record.
// `listClosedItems(storeFile)` reads each record of a store, also with no host.
// `GET /api/items/closed` of the web gateway gives the records as a JSON array, newest first, each text through the redactor of the host.
import type { Harness } from "@earendil-works/pi-durable";
import { exportOf } from "./host_modules.ts";

export type ClosingReason = "allowed" | "denied" | "answered" | "withdrawn" | "overtaken" | "team lead ended";

export type ClosedItem = {
	item: { actionHash: string; kind?: string; childId?: string; number?: number; time?: number; text?: string };
	reason: ClosingReason;
	by: "engineer" | "host";
	closedAt: number;
	answer: string;
};

export type CloseItem = (harness: Harness, actionHash: string, close: Omit<ClosedItem, "item">) => Promise<ClosedItem | null>;

export const loadCloseItem = () => exportOf<CloseItem>("../attention_notification/closed_item.ts", "closeItem");
export const loadListClosedItems = () => exportOf<(storeFile: string) => ClosedItem[]>("../attention_notification/closed_item.ts", "listClosedItems");

/** Every closed record of the store. */
export const closedRecords = async (storeFile: string): Promise<ClosedItem[]> => (await loadListClosedItems())(storeFile);

/** The records of one action hash. */
export const recordsOf = async (storeFile: string, actionHash: string) => (await closedRecords(storeFile)).filter((record) => record.item.actionHash === actionHash);
