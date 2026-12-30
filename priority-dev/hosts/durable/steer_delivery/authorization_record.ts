import { defineDocFamily, type Harness } from "@earendil-works/pi-durable";
import type { DeciderOutcome } from "../decider_call/decider_call.ts";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";

/** The document kind that the waiting-work report reads. A record with a null `sentAt` is a pending steer. */
export const AUTHORIZATION_RECORD_KIND = "priority.authorization_record";

/** The rule id of the authorization record of a steer that the engineer allowed. */
export const PRESS_RULE_ID = "engineer-press";

/** One authorization record. It is written before the send, with `sentAt` null, and `sentAt` is set when the route has taken the steer. */
export type AuthorizationRecord = {
	childId: string;
	/** The id of the steer. The record is kept under it, and under its action hash when an older store wrote it with none. */
	steerId?: string;
	actionHash: string;
	readingHash: string;
	followsD1: boolean;
	ruleId: string;
	at: number;
	sentAt: number | null;
	/** The text of the steer, for the report of a lost one. */
	text?: string;
	/** When the host found that the sent steer is not in the session file. A new send clears it. */
	lostAt?: number;
	/** The decider that gave the ALLOW, when a DECIDE rule gave it: its url (no query string, no credentials), its answer, and its latency. */
	decidedBy?: DeciderOutcome;
};

const AuthorizationRecords = defineDocFamily<AuthorizationRecord, AuthorizationRecord>({
	kind: AUTHORIZATION_RECORD_KIND,
	version: 1,
	family: true,
	scope: "session",
	initial: (seed) => seed,
	checkpointWhen: () => false,
});

const keyOf = (record: AuthorizationRecord) => record.steerId ?? record.actionHash;

/** The record of one steer, or undefined when none is live. */
export async function findAuthorizationRecord(harness: Harness, steerId: string): Promise<Readonly<AuthorizationRecord> | undefined> {
	return harness.snapshot(AuthorizationRecords, steerId, BACKGROUND_CONTEXT);
}

/** Write the record of a steer. A live record of the same steer stays as it is, so a retry keeps the first `at`. */
export async function writeAuthorizationRecord(harness: Harness, record: AuthorizationRecord): Promise<void> {
	await harness.commit(async (tx) => {
		await tx.doc(AuthorizationRecords, keyOf(record), record);
	}, BACKGROUND_CONTEXT);
}

/** Set `sentAt`: the steer has left the pending list. */
export async function markSent(harness: Harness, record: AuthorizationRecord, sentAt: number): Promise<void> {
	await harness.commit(async (tx) => {
		const draft = await tx.doc(AuthorizationRecords, keyOf(record), record);
		draft.sentAt = sentAt;
		delete draft.lostAt;
	}, BACKGROUND_CONTEXT);
}

/** Set `lostAt`: the steer can be sent again under its id. */
export async function markLost(harness: Harness, record: AuthorizationRecord, lostAt: number): Promise<void> {
	await harness.commit(async (tx) => {
		(await tx.doc(AuthorizationRecords, keyOf(record), record)).lostAt = lostAt;
	}, BACKGROUND_CONTEXT);
}
