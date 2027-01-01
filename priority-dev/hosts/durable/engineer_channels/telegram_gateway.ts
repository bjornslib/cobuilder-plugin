import { setTimeout as sleep } from "node:timers/promises";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId } from "@earendil-works/pi-durable";
import { isAsk, openAttentionItems } from "../attention_notification/attention_item.ts";
import { closeItem } from "../attention_notification/closed_item.ts";
import type { Notifier } from "../attention_notification/attention_notifier.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { guardGoalExecution } from "../cost_target/stop_at_target.ts";
import { answerText } from "../telegram_delivery/engineer_message.ts";
import { createTelegramOutbox, textParts } from "../telegram_delivery/telegram_outbox.ts";
import { jobsStartedIn, type TelegramSetting } from "../telegram_delivery/telegram_job_chat.ts";
import type { GrantHost } from "../goal_delivery/held_start.ts";
import type { OversightHost } from "../team_lead_oversight/oversight_host.ts";
import { itemAnswer } from "./telegram_item_answer.ts";
import { allowCodeOf, pressByCode } from "./telegram_allow.ts";
import { type TelegramApi, type TelegramMessage, type TelegramUpdate, telegramUpdate } from "./telegram_channel.ts";
import { ENGINEER_ENTRY, FORWARDED_ENTRY } from "./engineer_input.ts";

/**
 * `log` takes each line that the gateway reports, default the console. `setting` is `--telegram-all-jobs`: without it, only the jobs that the engineer
 * started on Telegram send their messages to Telegram.
 */
export type ServeTelegramOptions = {
	host: GrantHost & Pick<OversightHost, "askedIn">;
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

const BUDGET_STOPPED_MESSAGE = "This goal is stopped because it reached its cost target (budget). Raise or clear the cost target to continue.";

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The answer of the orchestrator to one input: its text, the ids of the team leads that it started while it answered, and the numbers of the questions that it asked. An input with no answer gives "" and none. */
type Answer = { text: string; jobs: string[]; asked: number[] };

/** Wait for the answer of the orchestrator to the input of `requestId`. */
async function answerTo(host: ServeTelegramOptions["host"], requestId: string): Promise<Answer> {
	const conversationId = Number(host.orchestratorId) as ConversationId;
	const record = await host.harness.commit((tx) => tx.submissionByRequest(conversationId, requestId), BACKGROUND_CONTEXT);
	const submission = record === undefined ? undefined : await host.harness.submission(record.id, BACKGROUND_CONTEXT);
	const settled = await submission?.wait(BACKGROUND_CONTEXT);
	if (settled?.type !== "input" || settled.status !== "done") return { text: "", jobs: [], asked: [] };
	const { text, end } = await answerText(host.harness, host.orchestratorId, Number(settled.answer));
	const from = Number(settled.entry);
	return { text, jobs: await jobsStartedIn(host.harness, host.orchestratorId, from, end), asked: await host.askedIn(from, end) };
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
	const outbox = await createTelegramOutbox({ host: o.host, api: o.api, log, setting: o.setting ?? { allJobs: false }, answering: () => replies.size, replies: (requestId) => admitted.has(requestId) });
	let open = true;
	let offset: number | undefined;

	async function reply(u: TelegramUpdate, message: TelegramMessage): Promise<void> {
		const { text, jobs, asked } = await answerTo(o.host, message.requestId);
		if (u.message === undefined) return;
		await outbox.jobsStarted(jobs, u.message.chat.id);
		const said = [text, ...asked.map((number) => `To answer, send: #${number} your words`)].join("\n\n");
		// A question must reach him, so the outbox sends it, and sends it again after a failed send.
		if (asked.length > 0) return outbox.answer(message.requestId, u.message.chat.id, said, asked);
		if (open && text !== "") for (const part of textParts(o.host.redact(said))) await o.api.sendMessage({ chat_id: u.message.chat.id, text: part });
	}

	/** One answer of the gateway that runs beside the poll. */
	function track(u: TelegramUpdate, answering: Promise<void>): void {
		const sent = answering.catch((error: unknown) => log(`Telegram reply to update ${u.update_id} failed: ${messageOf(error)}`));
		replies.add(sent);
		void sent.finally(() => {
			replies.delete(sent);
			outbox.poke();
		});
	}

	/** `/allow <code>`: press Allow on the grant item of the code, and say what happened. No model sees it. */
	async function allow(code: string, chat: number): Promise<void> {
		const { reply: said, childId } = await pressByCode(o.host, code);
		if (childId !== undefined) await outbox.jobsStarted([childId], chat);
		if (open) for (const part of textParts(o.host.redact(said))) await o.api.sendMessage({ chat_id: chat, text: part });
	}

	async function rootAllowed(chat: number): Promise<boolean> {
		const host = o.host as OversightHost;
		if (typeof host.teamLeads !== "function") return true;
		if (await guardGoalExecution(host, { orchestratorId: "root" })) return true;
		if (open) await o.api.sendMessage({ chat_id: chat, text: BUDGET_STOPPED_MESSAGE });
		return false;
	}

	async function admit(u: TelegramUpdate): Promise<void> {
		const message = telegramUpdate(u, o.allow);
		if (message === null || admitted.has(message.requestId)) return;
		admitted.add(message.requestId);
		const { chat, from, text } = u.message!;
		if (from?.username !== undefined) await outbox.userWrote(from.username, chat.id);
		if (!(await rootAllowed(chat.id))) return;
		// Only a message that he typed presses: a forwarded or a bot message is no command.
		const code = message.typed ? allowCodeOf(text!) : undefined;
		if (code !== undefined) return track(u, allow(code, chat.id));
		await outbox.inputFrom(message.requestId, chat.id);
		// Only a message that he typed answers an item.
		const answer = message.typed ? await itemAnswer(o.host, text!) : undefined;
		const entry = { ...(message.typed ? ENGINEER_ENTRY : FORWARDED_ENTRY), data: { telegram: message.requestId } };
		await admitHostInput(o.host.harness, o.host.orchestratorId, answer?.content ?? message.content, message.requestId, entry);
		if (answer !== undefined) {
			await closeItem(o.host.harness, answer.actionHash, { reason: "answered", by: "engineer", closedAt: o.host.steering.now(), answer: o.host.redact(answer.words) });
		}
		track(u, reply(u, message));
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

	// A question that an earlier run opened and did not send goes now.
	for (const item of await openAttentionItems(o.host.harness, o.host.storage)) if (isAsk(item)) await outbox.notifier.send(item);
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
