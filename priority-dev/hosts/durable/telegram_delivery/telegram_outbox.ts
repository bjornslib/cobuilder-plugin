import { type AttentionItem, isAsk } from "../attention_notification/attention_item.ts";
import type { Notifier } from "../attention_notification/attention_notifier.ts";
import { watchedSince } from "../attention_notification/escalation_watch.ts";
import { grantText } from "../engineer_channels/telegram_allow.ts";
import type { TelegramApi } from "../engineer_channels/telegram_channel.ts";
import { findHeldStart } from "../goal_delivery/held_start.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { type EngineerMessage, engineerMessages, readEntries } from "./engineer_message.ts";
import { openDeliveryRecord, type PendingAttention } from "./telegram_delivery_record.ts";
import { telegramChatFor, type TelegramSetting, usernameKey } from "./telegram_job_chat.ts";

/** The longest text of one Telegram message. */
export const TELEGRAM_TEXT_LIMIT = 4096;
/** How often the outbox looks for a new message of the orchestrator, in ms. */
const POLL_MS = 250;
/** The wait before the outbox sends a message again after its send failed, and the number of sends after which it gives up. */
const RETRY_MS = 1_000;
const MAX_SENDS = 5;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** `text` in parts of at most `TELEGRAM_TEXT_LIMIT` characters, in order. A part ends at the last white space that it holds, when it holds one. */
export function textParts(text: string): string[] {
	const parts: string[] = [];
	let rest = text.trim();
	while (rest.length > TELEGRAM_TEXT_LIMIT) {
		const window = rest.slice(0, TELEGRAM_TEXT_LIMIT);
		const space = Math.max(window.lastIndexOf("\n"), window.lastIndexOf(" "));
		let cut = space > 0 ? space : TELEGRAM_TEXT_LIMIT;
		if (space <= 0 && /[\uD800-\uDBFF]/.test(window.charAt(cut - 1))) cut -= 1;
		parts.push(rest.slice(0, cut).trim());
		rest = rest.slice(cut).trim();
	}
	return rest === "" ? parts : [...parts, rest];
}

/** The text of the Telegram message for a question item: who asks, the question, and how to answer it. */
function questionText(item: AttentionItem): string {
	const who = item.childId === undefined ? "the orchestrator" : `team lead ${item.childId}`;
	const lines = (item.text ?? "").split("\n").map((line) => `> ${line}`);
	return [`Question #${item.number}: ${who} asks you (${item.level}).`, ...lines, `To answer, send: #${item.number} your words`].join("\n");
}

/** The text of the Telegram message for an attention item: who asks, the steer or the board post that waits, and the reason. */
function attentionText(item: AttentionItem): string {
	if (isAsk(item)) return questionText(item);
	if (item.grant !== undefined) return grantText({ ...item, grant: item.grant });
	const board = item.childId === undefined;
	const lines = [`${board ? "A board post of the orchestrator" : `Team lead ${item.childId}`} needs you (${item.level}, ${item.verdict} by ${item.ruleId}).`];
	if (item.text !== undefined) lines.push(`The ${board ? "post" : "steer"} that waits: ${item.text}`);
	if (item.reason !== undefined) lines.push(item.reason);
	return lines.join("\n");
}

export type TelegramOutboxOptions = {
	host: Pick<OversightHost, "harness" | "orchestratorId" | "redact">;
	api: TelegramApi;
	log: (line: string) => void;
	setting: TelegramSetting;
	/** How many answers to Telegram inputs the gateway still waits for. Such an answer can start a job, so a message with no chat waits for it. */
	answering(): number;
	/** True when the gateway sends the answer of the orchestrator to the input of `requestId`. */
	replies?(requestId: string): boolean;
};

export type TelegramOutbox = {
	/** The notifier that the host hands each new attention item to. */
	notifier: Notifier;
	/** An allowed user sent the input of `requestId` from `chat`: a grant item of its turn goes there. */
	inputFrom(requestId: string, chat: number): Promise<void>;
	/** Send the answer of the gateway to the input of `requestId`, which asks the questions `asked`, and send it again after a failed send. */
	answer(requestId: string, chat: number, text: string, asked: number[]): Promise<void>;
	/** The jobs that the orchestrator started while it answered an input from `chat`. */
	jobsStarted(childIds: string[], chat: number): Promise<void>;
	/** An allowed user wrote from `chat`. With the setting, the chat of its username is kept when `username` is that one. */
	userWrote(username: string, chat: number): Promise<void>;
	/** Look for something to send now. */
	poke(): void;
	close(): Promise<void>;
};

/**
 * Send each message to the engineer to the Telegram chat that `telegramChatFor` names, once and in order. The messages are the orchestrator messages
 * in the conversation (the answer to a Telegram input excepted, which the gateway sends) and the attention items that the notifier gets.
 * The chats and what went are in the store, so a restart sends nothing twice. A message with no chat yet waits. A failed send is tried again.
 */
export async function createTelegramOutbox(o: TelegramOutboxOptions): Promise<TelegramOutbox> {
	const { harness, orchestratorId } = o.host;
	const record = await openDeliveryRecord(harness, orchestratorId);
	const failures = new Map<string, { sends: number; retryAt: number }>();
	let open = true;
	let running: Promise<void> | undefined;
	let again = false;

	const waitsForChat = () => o.setting.allJobs && record.value.users[usernameKey(o.setting.username)] === undefined;

	/** Send one part. "sent" when it went, "retry" when it failed and a later pass tries again, "given up" after the last try. */
	async function sendPart(key: string, chat: number, text: string): Promise<"sent" | "retry" | "given up"> {
		try {
			await o.api.sendMessage({ chat_id: chat, text });
		} catch (error) {
			const sends = (failures.get(key)?.sends ?? 0) + 1;
			o.log(`Telegram send of message ${key} failed (${sends} of ${MAX_SENDS}): ${messageOf(error)}`);
			failures.set(key, { sends, retryAt: Date.now() + RETRY_MS });
			return sends < MAX_SENDS ? "retry" : "given up";
		}
		failures.delete(key);
		return "sent";
	}

	/** Send the parts of one message that did not go. "final" when nothing is left to do for it, "open" when it waits. */
	async function deliver(key: string, m: EngineerMessage, blocked: Set<number>): Promise<"final" | "open"> {
		const chat = m.chat ?? telegramChatFor(m, record.value, o.setting);
		if (chat === null) return waitsForChat() || o.answering() > 0 ? "open" : "final";
		if (blocked.has(chat) || (failures.get(key)?.retryAt ?? 0) > Date.now()) {
			blocked.add(chat);
			return "open";
		}
		const parts = textParts(o.host.redact(m.text));
		for (let sent = record.value.sent[key] ?? 0; sent < parts.length; sent++) {
			const result = await sendPart(key, chat, parts[sent] as string);
			if (result === "retry") {
				blocked.add(chat);
				return "open";
			}
			const done = result === "sent" ? sent + 1 : parts.length;
			await record.change((r) => void (r.sent[key] = done));
			if (result === "given up") {
				o.log(`Telegram message ${key} is given up.`);
				break;
			}
		}
		return "final";
	}

	const attentionMessage = (item: PendingAttention): EngineerMessage => ({ kind: "attention", text: item.text, ...(item.about === null ? {} : { about: item.about }), ...(item.from === undefined ? {} : { from: item.from }), ...(item.chat === undefined ? {} : { chat: item.chat }) });

	/** The team lead of an allowed grant item belongs to the chat of the message that started its turn, however he allowed it. */
	async function attachAllowed(): Promise<void> {
		for (const [actionHash, chat] of Object.entries(record.value.grants ?? {})) {
			const held = await findHeldStart(harness, actionHash);
			if (held !== undefined && held.state !== "denied" && held.childId === undefined) continue;
			const childId = held?.childId;
			await record.change((r) => {
				// `/allow` from another chat has set its own.
				if (childId !== undefined) r.jobs[childId] ??= chat;
				delete r.grants?.[actionHash];
			});
		}
	}

	async function pass(): Promise<void> {
		const blocked = new Set<number>();
		const { messages, resume } = engineerMessages(await readEntries(harness, orchestratorId, record.value.cursor + 1), await watchedSince(harness));
		let undecided = resume;
		// After the read: each message about such a team lead in these entries then has its chat.
		await attachAllowed();
		for (const { key, turn, message } of messages) {
			if ((await deliver(key, message, blocked)) === "open") undecided = Math.min(undecided, turn);
		}
		for (const item of [...record.value.pending]) {
			if ((await deliver(item.key, attentionMessage(item), blocked)) === "open") continue;
			await record.change((r) => {
				r.pending = r.pending.filter((p) => p.key !== item.key);
				delete r.sent[item.key];
			});
		}
		const cursor = Math.max(record.value.cursor, undecided - 1);
		if (cursor === record.value.cursor) return;
		await record.change((r) => {
			r.cursor = cursor;
			for (const key of Object.keys(r.sent)) if (/^\d+$/.test(key) && Number(key) <= cursor) delete r.sent[key];
		});
	}

	/** One pass at a time. A poke while a pass runs makes one more pass after it. */
	function poke(): void {
		if (!open) return;
		if (running !== undefined) {
			again = true;
			return;
		}
		running = pass()
			.catch((error: unknown) => o.log(`Telegram outbox pass failed: ${messageOf(error)}`))
			.finally(() => {
				running = undefined;
				if (again) {
					again = false;
					poke();
				}
			});
	}

	const timer = setInterval(poke, POLL_MS);
	timer.unref();
	/** True when the gateway sends the escalation of this item to the chat that the item would go to. */
	function sentByGateway(item: AttentionItem): boolean {
		if (item.inReply !== true || item.from === undefined || o.replies?.(item.from) !== true) return false;
		const m: EngineerMessage = { kind: "attention", text: "", ...(item.childId === undefined ? { from: item.from } : { about: item.childId }) };
		const chat = telegramChatFor(m, record.value, o.setting);
		return chat === (record.value.origins?.[item.from] ?? null);
	}

	/** The action hash of each question item that the answer of the gateway asks, by its number. It is decided when that answer is queued. */
	const awaiting = new Map<number, string>();

	const askedOf = (r: { asked?: Record<string, true> }, hashes: string[]) => ({ ...r.asked, ...Object.fromEntries(hashes.map((hash) => [hash, true as const])) });

	/** Put the message of a new item in the queue of the record. A question item is decided once. */
	async function enqueue(item: AttentionItem): Promise<void> {
		const key = `attention:${item.actionHash}`;
		if (record.value.pending.some((p) => p.key === key) || record.value.asked?.[item.actionHash] === true) return;
		if (isAsk(item) && sentByGateway(item)) return void awaiting.set(item.number!, item.actionHash);
		const chat = item.grant === undefined || item.from === undefined ? undefined : record.value.origins?.[item.from];
		if (chat !== undefined) await record.change((r) => void (r.grants = { ...r.grants, [item.actionHash]: chat }));
		// A question about a team lead goes to the chat of its job, not to the chat of the turn.
		const from = isAsk(item) && item.childId !== undefined ? undefined : item.from;
		await record.change((r) => {
			if (isAsk(item)) r.asked = askedOf(r, [item.actionHash]);
			r.pending.push({ key, text: o.host.redact(attentionText(item)), about: item.childId ?? null, ...(from === undefined ? {} : { from }) });
		});
		poke();
	}

	poke();
	return {
		notifier: {
			send: enqueue,
		},
		async inputFrom(requestId, chat) {
			// Only the newest inputs can still be the one of a running turn.
			await record.change((r) => void (r.origins = Object.fromEntries([...Object.entries(r.origins ?? {}).slice(-99), [requestId, chat]])));
		},
		async answer(requestId, chat, text, asked) {
			await record.change((r) => {
				r.asked = askedOf(r, asked.flatMap((number) => awaiting.get(number) ?? []));
				r.pending.push({ key: `reply:${requestId}`, text, about: null, chat });
			});
			poke();
		},
		async jobsStarted(childIds, chat) {
			if (childIds.length > 0) await record.change((r) => void childIds.forEach((id) => void (r.jobs[id] = chat)));
		},
		async userWrote(username, chat) {
			const key = usernameKey(username);
			if (!o.setting.allJobs || key !== usernameKey(o.setting.username) || record.value.users[key] === chat) return;
			await record.change((r) => void (r.users[key] = chat));
			poke();
		},
		poke,
		async close() {
			open = false;
			clearInterval(timer);
			await running;
		},
	};
}
