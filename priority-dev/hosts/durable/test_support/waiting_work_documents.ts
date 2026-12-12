import { defineDocFamily, type Harness } from "@earendil-works/pi-durable";
import { context } from "./transcript_reader.ts";

/**
 * The two document kinds that the waiting-work report reads. Epic E4 writes the first when the steer gate lets a steer
 * pass (the authorization record, written before the send). Epic E6 writes the second when the gate says ASK or DENY
 * (the attention item). Both are Session documents of a family, keyed by the action hash. Later epics must use these kinds.
 */
export const AUTHORIZATION_RECORD_KIND = "priority.authorization_record";
export const ATTENTION_ITEM_KIND = "priority.attention_item";

/** An authorization record. `sentAt` is null until the steer is sent: a record with a null `sentAt` is a pending steer. */
export type AuthorizationRecordValue = {
	childId: string;
	actionHash: string;
	readingHash: string;
	followsD1: boolean;
	ruleId: string;
	at: number;
	sentAt: number | null;
};

/** An attention item, as `AttentionItem` of `attention_notification/attention_item.ts` (epic E6) shapes it. */
export type AttentionItemValue = {
	childId: string;
	level: "N0" | "N1" | "N2";
	verdict: "ASK" | "DENY";
	ruleId: string;
	actionHash: string;
	readingHash: string;
};

export const PENDING_STEER: AuthorizationRecordValue = {
	childId: "15",
	actionHash: "action-pending-1",
	readingHash: "reading-1",
	followsD1: true,
	ruleId: "steer-d1-continue",
	at: 1_700_000_000_000,
	sentAt: null,
};

export const SENT_STEER: AuthorizationRecordValue = {
	childId: "15",
	actionHash: "action-sent-1",
	readingHash: "reading-0",
	followsD1: true,
	ruleId: "steer-d1-continue",
	at: 1_699_999_000_000,
	sentAt: 1_699_999_000_500,
};

export const ATTENTION_ITEM: AttentionItemValue = {
	childId: "15",
	level: "N1",
	verdict: "ASK",
	ruleId: "no-match",
	actionHash: "action-ask-1",
	readingHash: "reading-1",
};

const AuthorizationRecord = defineDocFamily<AuthorizationRecordValue, AuthorizationRecordValue>({
	kind: AUTHORIZATION_RECORD_KIND,
	version: 1,
	family: true,
	scope: "session",
	initial: (seed) => seed,
	checkpointWhen: () => false,
});

const AttentionItem = defineDocFamily<AttentionItemValue, AttentionItemValue>({
	kind: ATTENTION_ITEM_KIND,
	version: 1,
	family: true,
	scope: "session",
	initial: (seed) => seed,
	checkpointWhen: () => false,
});

/** Write one pending steer, one sent steer, and one attention item into the store of a running host, as the later epics will. */
export async function seedWaitingDocuments(harness: Harness): Promise<void> {
	await harness.commit(async (tx) => {
		await tx.doc(AuthorizationRecord, PENDING_STEER.actionHash, PENDING_STEER);
		await tx.doc(AuthorizationRecord, SENT_STEER.actionHash, SENT_STEER);
		await tx.doc(AttentionItem, ATTENTION_ITEM.actionHash, ATTENTION_ITEM);
	}, context);
}
