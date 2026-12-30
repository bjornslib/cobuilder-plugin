import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, type Harness } from "@earendil-works/pi-durable";
import { newestEntry } from "./engineer_message.ts";
import type { JobChats } from "./telegram_job_chat.ts";

/** One attention item that waits for its send: `key` is `attention:<action hash>`, `about` the team lead, null for none, and `from` and `chat` as in `EngineerMessage`. An answer of the gateway has the key `reply:<request id>`. */
export type PendingAttention = { key: string; text: string; about: string | null; from?: string; chat?: number };

/**
 * What the Telegram delivery keeps in the store: the job chats, the chats of users, `cursor` (every entry up to it is decided), `sent` (how many parts of
 * each message to the engineer went already, by entry id or key), the attention items that wait for their send, and `grants`, the chat of each open grant
 * item that a Telegram message started, by action hash, and `asked`, each question item whose send is decided. It holds no token.
 */
export type DeliveryRecord = JobChats & { cursor: number; sent: Record<string, number>; pending: PendingAttention[]; grants?: Record<string, number>; asked?: Record<string, true> };

const DeliveryDoc = defineDoc<DeliveryRecord>({
	kind: "priority.telegram_delivery",
	version: 1,
	scope: "session",
	initial: () => ({ jobs: {}, users: {}, cursor: 0, sent: {}, pending: [] }),
	checkpointWhen: () => false,
});

/** The chat of each user that wrote to the bot, by `usernameKey`. */
export async function userChatsOf(harness: Harness): Promise<Record<string, number>> {
	return (await harness.snapshot(DeliveryDoc, BACKGROUND_CONTEXT))?.users ?? {};
}

/** The record in memory, and `change`, which applies one edit to it and to the store. */
export type OpenedRecord = { value: DeliveryRecord; change(edit: (record: DeliveryRecord) => void): Promise<void> };

/**
 * Open the delivery record of the store. A store that has none starts it after the entries that exist, so a later start of the Telegram
 * delivery sends none of the history. An edit must give the same result on the copy in memory and on the stored document.
 */
export async function openDeliveryRecord(harness: Harness, orchestratorId: string): Promise<OpenedRecord> {
	const stored = await harness.snapshot(DeliveryDoc, BACKGROUND_CONTEXT);
	const start = stored === undefined ? await newestEntry(harness, orchestratorId) : stored.cursor;
	const value: DeliveryRecord = stored === undefined ? { jobs: {}, users: {}, cursor: start, sent: {}, pending: [] } : structuredClone(stored);
	const change = async (edit: (record: DeliveryRecord) => void) => {
		edit(value);
		await harness.commit(async (tx) => {
			edit(await tx.doc(DeliveryDoc));
		}, BACKGROUND_CONTEXT);
	};
	if (stored === undefined) await change((record) => void (record.cursor = start));
	return { value, change };
}
