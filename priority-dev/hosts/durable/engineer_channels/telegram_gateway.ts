import { setTimeout as sleep } from "node:timers/promises";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { Message } from "@earendil-works/pi-ai";
import type { ConversationId } from "@earendil-works/pi-durable";
import type { Notifier } from "../attention_notification/attention_notifier.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { createTelegramOutbox, textParts } from "../telegram_delivery/telegram_outbox.ts";
import { jobsStartedIn, type TelegramSetting } from "../telegram_delivery/telegram_job_chat.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { type TelegramApi, type TelegramMessage, type TelegramUpdate, telegramUpdate } from "./telegram_channel.ts";
import { ENGINEER_ENTRY } from "./engineer_input.ts";

/**
 * `log` takes each line that the gateway reports, default the console. `setting` is `--telegram-all-jobs`: without it, only the jobs that the engineer
 * started on Telegram send their messages to Telegram.
 */
export type ServeTelegramOptions = {
	host: Pick<OversightHost, "harness" | "orchestratorId" | "redact">;
	api: TelegramApi;
	allow: Set<number>;
	log?: (line: string) => void;
	setting?: TelegramSetting;
};

/** `notifier` gets each new attention item of the host, and sends it to the chat of its job. */
export type TelegramGateway = { close(): Promise<void>; notifier: Notifier };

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

/** The answer of the orchestrator to one input: its text, and the ids of the team leads that it started while it answered. An input with no answer gives "" and none. */
type Answer = { text: string; jobs: string[] };

/** Wait for the answer of the orchestrator to the input of `requestId`. */
async function answerTo(host: ServeTelegramOptions["host"], requestId: string): Promise<Answer> {
	const conversationId = Number(host.orchestratorId) as ConversationId;
	const record = await host.harness.commit((tx) => tx.submissionByRequest(conversationId, requestId), BACKGROUND_CONTEXT);
	const submission = record === undefined ? undefined : await host.harness.submission(record.id, BACKGROUND_CONTEXT);
	const settled = await submission?.wait(BACKGROUND_CONTEXT);
	if (settled?.type !== "input" || settled.status !== "done") return { text: "", jobs: [] };
	const answer = settled.answer;
	const entry = await host.harness.commit((tx) => tx.entry(answer), BACKGROUND_CONTEXT);
	return { text: textOf(entry?.model), jobs: await jobsStartedIn(host.harness, host.orchestratorId, Number(settled.entry), Number(answer)) };
}

/**
 * Long poll `api` until `close`. Each allowed update becomes one host input of the orchestrator with the request id `telegram:<update_id>`,
 * and the answer of the orchestrator goes back with `sendMessage` to the chat of the update. An unknown sender gets no input and no reply.
 * Each update is confirmed: the next poll has the offset update_id + 1.
 * A team lead that the orchestrator starts while it answers an update belongs to the chat of that update. The outbox of `telegram_delivery/` sends
 * each later message to the engineer about that team lead to that chat (and, with the setting, every message to the chat of the user that it names).
 */
export async function serveTelegram(o: ServeTelegramOptions): Promise<TelegramGateway> {
	const log = o.log ?? ((line: string) => console.log(line));
	const admitted = new Set<string>();
	const replies = new Set<Promise<void>>();
	const outbox = await createTelegramOutbox({ host: o.host, api: o.api, log, setting: o.setting ?? { allJobs: false }, answering: () => replies.size });
	let open = true;
	let offset: number | undefined;

	async function reply(u: TelegramUpdate, message: TelegramMessage): Promise<void> {
		const { text, jobs } = await answerTo(o.host, message.requestId);
		if (u.message === undefined) return;
		await outbox.jobsStarted(jobs, u.message.chat.id);
		if (open && text !== "") for (const part of textParts(o.host.redact(text))) await o.api.sendMessage({ chat_id: u.message.chat.id, text: part });
	}

	async function admit(u: TelegramUpdate): Promise<void> {
		const message = telegramUpdate(u, o.allow);
		if (message === null || admitted.has(message.requestId)) return;
		admitted.add(message.requestId);
		if (u.message?.from?.username !== undefined) await outbox.userWrote(u.message.from.username, u.message.chat.id);
		await admitHostInput(o.host.harness, o.host.orchestratorId, message.content, message.requestId, ENGINEER_ENTRY);
		const sent = reply(u, message).catch((error: unknown) => log(`Telegram reply to update ${u.update_id} failed: ${messageOf(error)}`));
		replies.add(sent);
		void sent.finally(() => {
			replies.delete(sent);
			outbox.poke();
		});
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
		notifier: outbox.notifier,
		async close() {
			open = false;
			await Promise.allSettled([...replies]);
			await outbox.close();
		},
	};
}
