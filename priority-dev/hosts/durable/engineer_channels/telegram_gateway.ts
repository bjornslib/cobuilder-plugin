import { setTimeout as sleep } from "node:timers/promises";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { Message } from "@earendil-works/pi-ai";
import type { ConversationId } from "@earendil-works/pi-durable";
import { admitHostInput } from "../conversation_host/host_input.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { type TelegramApi, type TelegramMessage, type TelegramUpdate, telegramUpdate } from "./telegram_channel.ts";

/** `log` takes each line that the gateway reports, default the console. */
export type ServeTelegramOptions = { host: Pick<OversightHost, "harness" | "orchestratorId">; api: TelegramApi; allow: Set<number>; log?: (line: string) => void };

export type TelegramGateway = { close(): Promise<void> };

/** The long poll of one getUpdates call, in seconds. */
const POLL_SECONDS = 25;
/** The wait before the next getUpdates after a failed one. */
const RETRY_MS = 1_000;

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const textOf = (messages: readonly Message[] | undefined): string =>
	(messages ?? [])
		.flatMap((message) => (message.role !== "assistant" ? [] : message.content.map((block) => (block.type === "text" ? block.text : ""))))
		.join("")
		.trim();

/** Wait for the answer of the orchestrator to the input of `requestId`, and give its text. An input with no answer gives "". */
async function answerTo(host: ServeTelegramOptions["host"], requestId: string): Promise<string> {
	const conversationId = Number(host.orchestratorId) as ConversationId;
	const record = await host.harness.commit((tx) => tx.submissionByRequest(conversationId, requestId), BACKGROUND_CONTEXT);
	const submission = record === undefined ? undefined : await host.harness.submission(record.id, BACKGROUND_CONTEXT);
	const settled = await submission?.wait(BACKGROUND_CONTEXT);
	if (settled?.type !== "input" || settled.status !== "done") return "";
	const answer = settled.answer;
	const entry = await host.harness.commit((tx) => tx.entry(answer), BACKGROUND_CONTEXT);
	return textOf(entry?.model);
}

/**
 * Long poll `api` until `close`. Each allowed update becomes one host input of the orchestrator with the request id `telegram:<update_id>`,
 * and the answer of the orchestrator goes back with `sendMessage` to the chat of the update. An unknown sender gets no input and no reply.
 * Each update is confirmed: the next poll has the offset update_id + 1.
 */
export async function serveTelegram(o: ServeTelegramOptions): Promise<TelegramGateway> {
	const log = o.log ?? ((line: string) => console.log(line));
	const admitted = new Set<string>();
	const replies = new Set<Promise<void>>();
	let open = true;
	let offset: number | undefined;

	async function reply(u: TelegramUpdate, message: TelegramMessage): Promise<void> {
		const text = await answerTo(o.host, message.requestId);
		if (open && text !== "" && u.message !== undefined) await o.api.sendMessage({ chat_id: u.message.chat.id, text });
	}

	async function admit(u: TelegramUpdate): Promise<void> {
		const message = telegramUpdate(u, o.allow);
		if (message === null || admitted.has(message.requestId)) return;
		admitted.add(message.requestId);
		await admitHostInput(o.host.harness, o.host.orchestratorId, message.content, message.requestId);
		const sent = reply(u, message).catch((error: unknown) => log(`Telegram reply to update ${u.update_id} failed: ${messageOf(error)}`));
		replies.add(sent);
		void sent.finally(() => replies.delete(sent));
	}

	async function poll(): Promise<void> {
		while (open) {
			let updates: TelegramUpdate[];
			try {
				updates = await o.api.getUpdates({ offset, timeout: POLL_SECONDS });
			} catch (error) {
				if (open) log(messageOf(error));
				await sleep(RETRY_MS);
				continue;
			}
			for (const u of updates) {
				if (!open) return;
				offset = Math.max(offset ?? 0, u.update_id + 1);
				await admit(u).catch((error: unknown) => log(`Telegram update ${u.update_id} failed: ${messageOf(error)}`));
			}
		}
	}

	void poll();
	return {
		async close() {
			open = false;
			await Promise.allSettled([...replies]);
		},
	};
}
