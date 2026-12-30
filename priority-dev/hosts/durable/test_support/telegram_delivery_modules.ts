import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { createModels , type Models } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import type { Harness } from "@earendil-works/pi-durable";
import { expect } from "vitest";
import { type AttentionItem, fakeNotifier, type Notifier } from "./attention_modules.ts";
import { exportOf } from "./host_modules.ts";
import { GOAL_INTRO, type GoalCall } from "./goal_model.ts";
import { fakeRoute, loadStartOversightHost } from "./oversight_modules.ts";
import { fakeProcessPort } from "./process_port.ts";
import { messageText, SCRIPTED_MODEL } from "./scripted_model.ts";
import { loadReplyAskGate, messageLine, sessionTextAt, TEAM_LEAD_FILE } from "./steer_gate_modules.ts";
import { type SeenStop, seenStop } from "./steering_model.ts";
import { loadServeTelegram, type ServeTelegramOptions, type TelegramApi, type TelegramGateway, type TelegramUpdate, textUpdate } from "./telegram_channel_modules.ts";
import { loadServeWebPage, type WebGateway, type WebPageState } from "./web_channel_modules.ts";
import { waitUntil } from "./transcript_reader.ts";
import type { TeamLeadBoard } from "../team_lead_board/team_lead_board_contract.ts";

/**
 * The pinned contract of telegram_delivery/ (slice 23, Telegram follows a job, epic E8).
 *
 * telegram_job_chat.ts: `telegramChatFor(m, jobs, setting)` gives the Telegram chat of one message to the engineer, or null for the web page only.
 *   - `m.about` is the childId of the job (the team lead) that the message is about. A message about no job has no `about`.
 *   - `jobs.jobs` maps the childId of each job that the orchestrator started while it answered a Telegram input to the chat of that input.
 *   - `jobs.users` maps a Telegram username, in lower case and with no leading @, to the chat that the host learned from an update of that user.
 *   - With `{ allJobs: false }`, a message about a job of `jobs.jobs` goes to its chat, and any other message gives null.
 *   - With `{ allJobs: true, username }`, every message goes to the chat of that username (matched in any case) once `jobs.users` holds it.
 */
export type TelegramSetting = { allJobs: false } | { allJobs: true; username: string };

export type EngineerMessage = { kind: "orchestrator-to-engineer" | "attention"; text: string; about?: string };

export type JobChats = { jobs: Record<string, number>; users: Record<string, number> };

export type TelegramChatFor = (m: EngineerMessage, jobs: JobChats, setting: TelegramSetting) => number | null;

export const loadTelegramChatFor = () => exportOf<TelegramChatFor>("../telegram_delivery/telegram_job_chat.ts", "telegramChatFor");

/**
 * engineer_channels/telegram_gateway.ts with telegram_delivery/telegram_outbox.ts: `serveTelegram(options)` also takes `storeFile` (the store of
 * the host) and `setting` (default `{ allJobs: false }`), and gives back `notifier`, a Notifier that the host's notifier hands each new attention item to.
 * Each message to the engineer goes once to the chat that `telegramChatFor` names: a later orchestrator message to the engineer (not the answer to a
 * Telegram input, which slice 15 sends), an `Escalate:` answer, and a new attention item. A text over 4096 characters goes in ordered parts.
 * The chat of each job, the chat of the username, and what was sent are in the store, so a restart on the same store sends nothing twice.
 */
export type ServeTelegramJobsOptions = ServeTelegramOptions & { storeFile: string; setting?: TelegramSetting };

export type TelegramJobGateway = TelegramGateway & { notifier?: Notifier };

export const loadServeTelegramJobs = async () => (await loadServeTelegram()) as unknown as (o: ServeTelegramJobsOptions) => Promise<TelegramJobGateway>;

/** The longest text of one Telegram message. */
export const TELEGRAM_TEXT_LIMIT = 4096;

/** One text message update from `fromId`, whose sender has the Telegram username `username`. */
export function userUpdate(updateId: number, fromId: number, username: string, text: string, chatId: number): TelegramUpdate {
	const u = textUpdate(updateId, fromId, text, chatId);
	const message = u.message as NonNullable<TelegramUpdate["message"]>;
	return { ...u, message: { ...message, from: { ...(message.from as { id: number }), username } as { id: number } } };
}

/** What the orchestrator does at a stop: a tool call, or a text answer. */
export type StopAnswer = GoalCall | string;

/**
 * An offline orchestrator model for a job. A host input that holds GOAL_INTRO gets one `start_team_lead` call with the goal. A stop gets `onStop(stop, index)`:
 * a tool call, or a text answer. A tool result gets "Tool result: <text>". Any other input gets "Heard".
 */
export function jobModel(onStop: (stop: SeenStop, index: number) => StopAnswer) {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	let stops = 0;
	const router: FauxResponseFactory = async (context) => {
		const last = [...context.messages].reverse().find((message) => message.role !== "system");
		const text = messageText(last);
		if (last?.role === "toolResult") return fauxAssistantMessage(fauxText(`Tool result: ${text}`));
		const stop = seenStop(text);
		if (stop !== undefined) {
			const answer = onStop(stop, stops++);
			return typeof answer === "string" ? fauxAssistantMessage(fauxText(answer)) : fauxAssistantMessage(fauxToolCall(answer.name, answer.args), { stopReason: "toolUse" });
		}
		const at = text.indexOf(GOAL_INTRO);
		if (at === -1) return fauxAssistantMessage(fauxText("Heard"));
		return fauxAssistantMessage(fauxToolCall("start_team_lead", { task: text.slice(at + GOAL_INTRO.length) }), { stopReason: "toolUse" });
	};
	faux.setResponses(Array.from({ length: 60 }, () => router));
	return { models };
}

const QUESTION_STOP = JSON.parse(readFileSync(join(import.meta.dirname, "..", "orchestrator_judgement", "fixtures", "stops", "question-needs-human.json"), "utf8")) as Record<string, unknown>;

export type JobHostOptions = {
	storeFile: string;
	api: TelegramApi;
	allow: Set<number>;
	onStop(stop: SeenStop, index: number): StopAnswer;
	/** A test seam: the orchestrator model in place of the job model, so `onStop` is not asked. */
	models?: Models;
	setting?: TelegramSetting;
	/** Gives the board calls of the team leads, as the route of a real host gets them. */
	onBoard?(board: TeamLeadBoard): void;
	/** The clock and the timers of the wake for board posts. Omitted: the real ones. */
	clock?: { now(): number; setTimer(run: () => unknown, ms: number): () => void };
	/** Run the rule orchestrator-reply as ASK, so a reply of the orchestrator opens an attention item. */
	replyAsk?: boolean;
};

/**
 * One oversight host on `storeFile` (fake route, fake machine, the job model), the web page, and the Telegram gateway with its outbox in front of it.
 * The notifier of the host hands each item to the fake notifier and then to the notifier of the Telegram gateway.
 */
export async function openJobHost(o: JobHostOptions) {
	const startOversightHost = await loadStartOversightHost();
	const files: Record<string, string> = { [TEAM_LEAD_FILE]: sessionTextAt() };
	// `priority read` names the leaf of the stop: m4 first, m6 after `laterStop`. One leaf gives one request id, so each stop needs its own.
	const readOutput: Record<string, unknown> = { ...structuredClone(QUESTION_STOP), leaf_id: "m4" };
	const { port } = fakeProcessPort(files, readOutput);
	const fake = fakeRoute();
	const notifications = await fakeNotifier(o.storeFile);
	let telegram: TelegramJobGateway | undefined;
	const notifier: Notifier = {
		async send(item: AttentionItem) {
			await notifications.notifier.send(item);
			await telegram?.notifier?.send(item);
		},
	};
	const gate = o.replyAsk === true ? await loadReplyAskGate() : undefined;
	const models = o.models ?? jobModel(o.onStop).models;
	const route = o.onBoard === undefined ? fake.route : { ...fake.route, onBoard: o.onBoard };
	const timing = o.clock === undefined ? {} : { now: o.clock.now, wake: { setTimer: o.clock.setTimer } };
	const host = await startOversightHost({ storeFile: o.storeFile, model: SCRIPTED_MODEL, models, route, ports: port, notifier, ...timing, ...(gate === undefined ? {} : { gate }) } as Parameters<typeof startOversightHost>[0]);
	const web: WebGateway = await (await loadServeWebPage())({ host, storeFile: o.storeFile, token: WEB_TOKEN, port: 0 });
	const logged: string[] = [];
	const serveTelegram = await loadServeTelegramJobs();
	telegram = await serveTelegram({ host, api: o.api, allow: o.allow, log: (line) => logged.push(line), storeFile: o.storeFile, ...(o.setting === undefined ? {} : { setting: o.setting }) });
	const call = (path: string, init: RequestInit = {}) => fetch(new URL(path, web.url), { ...init, headers: { authorization: `Bearer ${WEB_TOKEN}`, "content-type": "application/json" } });
	let closed = false;
	return {
		host: host as typeof host & { harness: Harness },
		fake,
		files,
		notifications,
		logged,
		/** The Telegram gateway: its `notifier` gets each new attention item of the host. */
		gateway: telegram as TelegramJobGateway,
		/** The engineer writes on the web page. */
		async write(text: string, requestId: string) {
			expect((await call("/api/answer", { method: "POST", body: JSON.stringify({ text, requestId }) })).status).toBe(200);
		},
		async state(): Promise<WebPageState> {
			return (await call("/api/state")).json() as Promise<WebPageState>;
		},
		/** One `POST` of the web page with its token. */
		post: (path: string, body: object) => call(path, { method: "POST", body: JSON.stringify(body) }),
		/** A later stop of the team lead at leaf m6, after a question. */
		async laterStop() {
			files[TEAM_LEAD_FILE] = sessionTextAt([messageLine("m5", "m4", "user", "continue"), messageLine("m6", "m5", "assistant", [{ type: "text", text: "Which store keeps the marks?" }])]);
			readOutput.leaf_id = "m6";
			await fake.stop("m6");
		},
		/** Close the Telegram gateway, the web page, and the harness. A second call does nothing. */
		async close() {
			if (closed) return;
			closed = true;
			await telegram?.close();
			await web.close();
			await host.harness.close(BACKGROUND_CONTEXT);
		},
	};
}

const WEB_TOKEN = "job-web-token-41c7";

/** The texts sent to `chat`, in send order. */
export const sentTo = (sent: { chat_id: number; text: string }[], chat: number) => sent.filter((message) => message.chat_id === chat).map((message) => message.text);

/** Poll until `holds`, then assert it, so a step that never comes fails on an assertion that names `what`, not on the test timeout. */
export async function expectSoon<T>(check: () => Promise<T>, holds: (value: T) => boolean, what: string, timeoutMs = 10_000): Promise<T> {
	const value = await waitUntil(check, holds, timeoutMs);
	expect(holds(value), what).toBe(true);
	return value;
}
