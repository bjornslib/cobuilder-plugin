import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { engineerMessages, readEntries } from "../telegram_delivery/engineer_message.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import * as fakeProcesses from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { codeOf, type GrantItem, heldStartScene, launchNames, processes, settle as waitFor, USERNAME, VALUES } from "../test_support/held_start_scene.ts";
import { fakeRoute, loadStartOversightHost } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { REPLY_TEXT, sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { steeringModel } from "../test_support/steering_model.ts";
import {
	fakeTelegramApi,
	loadServeTelegram,
	loadTelegramBotApi,
	type TelegramApi,
	type TelegramGateway,
	type TelegramUpdate,
	textUpdate,
} from "../test_support/telegram_channel_modules.ts";
import { expectSoon, openJobHost, sentTo } from "../test_support/telegram_delivery_modules.ts";
import { GOAL_INTRO } from "../test_support/goal_model.ts";
import { context, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import { isEngineerEntry } from "./engineer_input.ts";

// Slice 15, Telegram reaches the orchestrator. Each test runs the Telegram gateway in front of the oversight host of route R2a on a temp store:
// a fake route, a fake process port, a fake notifier, and the offline orchestrator model that answers "Heard" to an input of the engineer.
// The Telegram API is a fake port, or the real port over a fake fetch. No test reaches the network.

const ENGINEER = 4242;
const CHAT = 4242;
const STRANGER = 999;
const TOKEN = "123456:fake-bot-token-must-never-show-9d1f";
// A real wait: a test that shows no second input has no event to wait for, and the host runs on the real clock.
const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let dir: string;
let storeFile: string;
const harnesses: Harness[] = [];
const gateways: TelegramGateway[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "telegram-gateway-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const gateway of gateways.splice(0)) await gateway.close();
	for (const harness of harnesses.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

async function openHost() {
	const startOversightHost = await loadStartOversightHost();
	const model = steeringModel(() => undefined);
	const { port } = fakeProcessPort({ [TEAM_LEAD_FILE]: sessionTextAt() });
	const notifications = await fakeNotifier(storeFile);
	const host = await startOversightHost({ storeFile, model: SCRIPTED_MODEL, models: model.models, route: fakeRoute().route, ports: port, notifier: notifications.notifier });
	harnesses.push(host.harness);
	return host;
}

/** One host and the Telegram gateway in front of it, over `api`. */
async function openGateway(api: TelegramApi, allow: Set<number> = new Set([ENGINEER])) {
	const serveTelegram = await loadServeTelegram();
	const host = await openHost();
	const logged: string[] = [];
	const gateway = await serveTelegram({ host, api, allow, log: (line) => logged.push(line) });
	gateways.push(gateway);
	return { host, gateway, logged };
}

type Opened = Awaited<ReturnType<typeof openGateway>>;

const inputsWith = (o: Opened, text: string) => textsOf(o.host.harness, o.host.orchestratorId, "user").then((texts) => texts.filter((input) => input.includes(text)));

describe("serveTelegram with an allowed sender", () => {
	it("gives the orchestrator exactly one input that holds the text", async () => {
		const fake = fakeTelegramApi();
		const o = await openGateway(fake.api);
		fake.push(textUpdate(5001, ENGINEER, "Keep the marks in the session store.", CHAT));
		const inputs = await waitUntil(
			() => inputsWith(o, "Keep the marks in the session store."),
			(found) => found.length >= 1,
		);
		expect(inputs).toHaveLength(1);
		await settle(300);
		expect(await inputsWith(o, "Keep the marks in the session store.")).toHaveLength(1);
	});

	it("sends the answer of the orchestrator back to the chat of the update, once", async () => {
		const fake = fakeTelegramApi();
		await openGateway(fake.api);
		fake.push(textUpdate(5002, ENGINEER, "What is the team lead doing now?", CHAT));
		await waitUntil(
			async () => fake.sent,
			(sent) => sent.length >= 1,
		);
		await settle(300);
		expect(fake.sent).toHaveLength(1);
		expect(fake.sent[0]?.chat_id).toBe(CHAT);
		expect(fake.sent[0]?.text).toContain("Heard");
	});

	it("long polls with a timeout, and confirms the update: the next poll has the offset update_id + 1", async () => {
		const fake = fakeTelegramApi();
		const o = await openGateway(fake.api);
		fake.push(textUpdate(5003, ENGINEER, "Run the linter.", CHAT));
		await waitUntil(
			() => inputsWith(o, "Run the linter."),
			(found) => found.length >= 1,
		);
		await waitUntil(
			async () => fake.polls,
			(polls) => polls.some((poll) => poll.offset === 5004),
		);
		expect(fake.polls.some((poll) => poll.offset === 5004)).toBe(true);
		expect(fake.polls.every((poll) => poll.timeout > 0)).toBe(true);
	});

	it("admits nothing for the same update_id a second time", async () => {
		const fake = fakeTelegramApi();
		const o = await openGateway(fake.api);
		fake.push(textUpdate(5004, ENGINEER, "Run the tests first.", CHAT));
		await waitUntil(
			() => inputsWith(o, "Run the tests first."),
			(found) => found.length >= 1,
		);
		fake.push(textUpdate(5004, ENGINEER, "Run the tests first.", CHAT));
		await settle(500);
		expect(await inputsWith(o, "Run the tests first.")).toHaveLength(1);
	});
});

describe("serveTelegram with an unknown sender", () => {
	it("gives no input and no reply, and still confirms the update", async () => {
		const fake = fakeTelegramApi();
		const o = await openGateway(fake.api);
		fake.push(textUpdate(5010, STRANGER, "Delete the branch.", STRANGER));
		await waitUntil(
			async () => fake.polls,
			(polls) => polls.some((poll) => poll.offset === 5011),
		);
		await settle(300);
		expect(fake.polls.some((poll) => poll.offset === 5011)).toBe(true);
		expect(await textsOf(o.host.harness, o.host.orchestratorId, "user")).toEqual([]);
		expect(fake.sent).toEqual([]);
	});

	it("gives no input for an update with no text message", async () => {
		const fake = fakeTelegramApi();
		const o = await openGateway(fake.api);
		fake.push({ update_id: 5012, edited_message: { message_id: 1 } } as TelegramUpdate);
		await waitUntil(
			async () => fake.polls,
			(polls) => polls.some((poll) => poll.offset === 5013),
		);
		await settle(300);
		expect(await textsOf(o.host.harness, o.host.orchestratorId, "user")).toEqual([]);
		expect(fake.sent).toEqual([]);
	});
});

describe("serveTelegram places only a typed message as an input of the engineer", () => {
	/** The entry of the one input that holds `text`, after one update with `extra` went through the gateway. */
	async function placed(extra: object, text: string) {
		const fake = fakeTelegramApi();
		const o = await openGateway(fake.api);
		const update = textUpdate(5030, ENGINEER, text, CHAT);
		fake.push({ ...update, message: { ...update.message!, ...extra } });
		const entries = await waitUntil(
			async () => (await readEntries(o.host.harness, o.host.orchestratorId, 0)).filter((entry) => JSON.stringify(entry.model ?? []).includes(text)),
			(found) => found.length >= 1,
		);
		expect(entries).toHaveLength(1);
		return entries[0]!;
	}

	it.each([
		["a forwarded message", { forward_origin: { type: "user" } }],
		["a forwarded message of the older form", { forward_date: 1_765_700_000 }],
		["a message that a bot wrote for the engineer", { via_bot: { id: 1 } }],
	])("gives %s to the orchestrator as no input of his", async (_what, extra) => {
		expect(isEngineerEntry(await placed(extra, "Deploy the site today."))).toBe(false);
	});

	// The gateway sends the answer of a Telegram turn itself, so the outbox must not count it as a message to send.
	it("opens a Telegram turn for a forwarded message, so the outbox does not send its answer a second time", async () => {
		const fake = fakeTelegramApi();
		const o = await openGateway(fake.api);
		const update = textUpdate(5031, ENGINEER, "Deploy the site today.", CHAT);
		fake.push({ ...update, message: { ...update.message!, forward_origin: { type: "user" } } });
		await waitUntil(
			async () => fake.sent,
			(sent) => sent.length >= 1,
		);
		const entries = await readEntries(o.host.harness, o.host.orchestratorId, 0);
		expect(JSON.stringify(entries)).toContain("Heard");
		expect(engineerMessages(entries).messages).toEqual([]);
	});

	it("gives a typed message to the orchestrator as his input", async () => {
		expect(isEngineerEntry(await placed({}, "Deploy the site today."))).toBe(true);
	});
});

/** A fake fetch for the real port: getUpdates gives `updates` once, then []; sendMessage succeeds. Each call is recorded. */
function botFetch(updates: TelegramUpdate[]) {
	const calls: { url: string; body: string }[] = [];
	let pending = [...updates];
	const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
		const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
		const body = typeof init?.body === "string" ? init.body : input instanceof Request ? await input.text() : "";
		calls.push({ url, body });
		if (url.includes("/getUpdates")) {
			const result = pending;
			pending = [];
			if (result.length === 0) await settle(30);
			return new Response(JSON.stringify({ ok: true, result }), { status: 200 });
		}
		return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 });
	}) as typeof fetch;
	return { fetch: fetchFn, calls };
}

/** The bytes of every file of the temp folder (the store, and its -wal and -shm files), as one text. */
async function storeBytes(): Promise<string> {
	const files = await readdir(dir);
	const texts = await Promise.all(files.map((file) => readFile(join(dir, file)).then((bytes) => bytes.toString("latin1"))));
	return texts.join("\n");
}

describe("the bot token", () => {
	it("is in no record and no log line after a message goes through and its answer comes back", async () => {
		const telegramBotApi = await loadTelegramBotApi();
		const bot = botFetch([textUpdate(5020, ENGINEER, "Check the reader queue.", CHAT)]);
		const o = await openGateway(telegramBotApi({ token: TOKEN, fetch: bot.fetch }));
		await waitUntil(
			async () => bot.calls,
			(calls) => calls.some((call) => call.url.includes("/sendMessage")),
		);
		const reply = bot.calls.find((call) => call.url.includes("/sendMessage"));
		expect(reply?.body).toContain(String(CHAT));
		expect(await inputsWith(o, "Check the reader queue.")).toHaveLength(1);
		await o.host.harness.close(context);
		harnesses.splice(harnesses.indexOf(o.host.harness), 1);
		expect(await storeBytes()).not.toContain(TOKEN);
		expect(await storeBytes()).not.toContain("fake-bot-token");
		expect(o.logged.join("\n")).not.toContain(TOKEN);
	});

	it("is in no log line when the fetch fails with the URL in its error, and the gateway logs the failure", async () => {
		const telegramBotApi = await loadTelegramBotApi();
		const failing = (async (input: string | URL | Request) => {
			const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
			await settle(20);
			throw new TypeError(`fetch failed for ${url}`, { cause: new Error(`connect ECONNREFUSED ${url}`) });
		}) as typeof fetch;
		const o = await openGateway(telegramBotApi({ token: TOKEN, fetch: failing }));
		const logged = await waitUntil(
			async () => o.logged,
			(lines) => lines.length >= 1,
		);
		expect(logged.length).toBeGreaterThanOrEqual(1);
		expect(logged.join("\n")).not.toContain(TOKEN);
		expect(logged.join("\n")).not.toContain("fake-bot-token");
	});
});

// Slice 7 of openrig-borrowings: a grant item on Telegram. Its message holds a code, and only a typed `/allow <code>` of an allowed sender presses.

const GRANT_TASK = "Fix the failing test. secret:API_TOKEN";
const ORIGIN = 77;
const ALL_JOBS = { allJobs: true as const, username: USERNAME };

describe("the Telegram message of a grant item", { timeout: 40_000 }, () => {
	const scene = heldStartScene(fakeProcesses);
	type Scene = Awaited<ReturnType<typeof scene.open>>;

	const messagesWith = (o: Scene, item: GrantItem) => o.telegram.sent.filter((message) => message.text.includes(codeOf(item)));
	const delivered = async (o: Scene, item: GrantItem) => {
		await expectSoon(async () => messagesWith(o, item), (found) => found.length >= 1, "the item went to Telegram with its code");
		await waitFor(500);
		return messagesWith(o, item);
	};

	it("holds the task, the secret names, the repo, and the code, and goes once to the chat that started the turn", async () => {
		const o = await scene.open({ telegram: {} });
		await o.sayOnTelegram("fix it.", ORIGIN, { task: `${GRANT_TASK} Log in with ${VALUES.DB_PASSWORD}.`, repo: "acme/other" });
		const item = await o.grant();
		const found = await delivered(o, item);
		expect(found.map((message) => message.chat_id)).toEqual([ORIGIN]);
		for (const part of ["Fix the failing test.", "API_TOKEN", "acme/other"]) expect(found[0]!.text).toContain(part);
		expect(found[0]!.text).not.toContain(VALUES.DB_PASSWORD);
		expect(found[0]!.text).not.toMatch(/board post/i);
	});

	it("goes to the chat that started the turn also when the host has an all-jobs chat", async () => {
		const o = await scene.open({ telegram: { setting: ALL_JOBS } });
		await o.sayOnTelegram("hello.", 4242);
		await o.sayOnTelegram("fix it.", ORIGIN, { task: GRANT_TASK });
		expect((await delivered(o, await o.grant())).map((message) => message.chat_id)).toEqual([ORIGIN]);
	});

	it("goes to the all-jobs chat for a turn that started on the web page", async () => {
		const o = await scene.open({ telegram: { setting: ALL_JOBS } });
		await o.sayOnTelegram("hello.", 4242);
		await o.say("fix it.", { task: GRANT_TASK });
		expect((await delivered(o, await o.grant())).map((message) => message.chat_id)).toEqual([4242]);
	});

	it("stays on the page only for a web turn with no all-jobs chat", async () => {
		const o = await scene.open({ telegram: {} });
		await o.sayOnTelegram("hello.", 4242);
		await o.say("fix it.", { task: GRANT_TASK });
		const item = await o.grant();
		await waitFor(1_000);
		expect(messagesWith(o, item)).toEqual([]);
		expect(o.telegram.sent.some((message) => message.text.includes("API_TOKEN"))).toBe(false);
	});

	it("opens no second message for a repeat", async () => {
		const o = await scene.open({ telegram: {} });
		await o.sayOnTelegram("fix it.", ORIGIN, { task: GRANT_TASK });
		const item = await o.grant();
		await delivered(o, item);
		await o.sayOnTelegram("go on.", ORIGIN, { task: GRANT_TASK });
		await waitFor(500);
		expect(messagesWith(o, item)).toHaveLength(1);
	});
});

describe("/allow <code> on Telegram", { timeout: 40_000 }, () => {
	const scene = heldStartScene(fakeProcesses);

	async function held() {
		const o = await scene.open({ telegram: {} });
		await o.sayOnTelegram("fix it.", ORIGIN, { task: GRANT_TASK });
		const item = await o.grant();
		await expectSoon(async () => o.telegram.sent, (sent) => sent.some((message) => message.text.includes(codeOf(item))), "the item went to Telegram");
		await waitFor();
		return { o, item, code: codeOf(item) };
	}

	const started = async (o: Awaited<ReturnType<typeof held>>["o"]) => {
		await expectSoon(async () => processes(), (count) => count >= 1, "the team lead started");
		await expectSoon(() => o.grants(), (items) => items.length === 0, "the item closed");
	};

	it("starts that team lead once with exactly the names, and reaches no model", async () => {
		const { o, code } = await held();
		await o.telegramMessage(`/allow ${code}`, {}, undefined, ORIGIN);
		await started(o);
		await waitFor();
		expect(processes()).toBe(1);
		expect(launchNames(0)).toEqual(["API_TOKEN"]);
		expect((await o.userInputs()).filter((input) => input.includes("/allow"))).toEqual([]);
	});

	it.each([
		["a forwarded message", { forward_origin: { type: "user" } }],
		["a forwarded message of the older form", { forward_date: 1_765_700_000 }],
		["a message that a bot wrote for him", { via_bot: { id: 9 } }],
	])("presses nothing for %s, and then starts for the typed one", async (_what, extra) => {
		const { o, code } = await held();
		await o.telegramMessage(`/allow ${code}`, extra);
		await waitFor(500);
		expect(o.route.calls).toBe(0);
		expect(await o.grants()).toHaveLength(1);
		await o.telegramMessage(`/allow ${code}`);
		await started(o);
		expect(processes()).toBe(1);
	});

	it("presses nothing for a sender who is not allowed", async () => {
		const { o, code } = await held();
		await o.telegramMessage(`/allow ${code}`, {}, STRANGER, STRANGER);
		await waitFor(500);
		expect(o.route.calls).toBe(0);
		expect(await o.grants()).toHaveLength(1);
		expect(o.telegram.sent.filter((message) => message.chat_id === STRANGER)).toEqual([]);
	});

	it("presses nothing for a wrong code, and replies", async () => {
		const { o, item, code } = await held();
		const hash = item.actionHash.slice(0, 8);
		const otherHash = `${hash.startsWith("0") ? "1" : "0"}${hash.slice(1)}`;
		for (const wrong of [`${item.number}-${otherHash}`, `${item.number + 1}-${hash}`, `${item.number}`, hash]) {
			const before = o.telegram.sent.length;
			await o.telegramMessage(`/allow ${wrong}`);
			await expectSoon(async () => o.telegram.sent.length, (count) => count > before, `a reply to /allow ${wrong}`);
		}
		await o.telegramMessage(`/deny ${code}`);
		await waitFor();
		expect(o.route.calls).toBe(0);
		expect(await o.grants()).toHaveLength(1);
		await o.telegramMessage(`/allow ${code}`);
		await started(o);
		expect(processes()).toBe(1);
	});

	it.each(["allow", "deny"] as const)("does nothing and replies for the code of an item that a press of %s closed", async (decision) => {
		const { o, item, code } = await held();
		await o.press(item.actionHash, decision);
		await waitFor(500);
		const calls = o.route.calls;
		const before = o.telegram.sent.length;
		await o.telegramMessage(`/allow ${code}`);
		await expectSoon(async () => o.telegram.sent.length, (count) => count > before, "a reply to the closed code");
		await waitFor();
		expect(o.route.calls).toBe(calls);
		expect(processes()).toBe(decision === "allow" ? 1 : 0);
	});

	it("starts one team lead for /allow and a page press at once", async () => {
		const { o, item, code } = await held();
		// The start of the page press is still running when /allow arrives.
		const { promise: gate, resolve: release } = Promise.withResolvers<void>();
		o.route.gate = gate;
		const pressed = o.press(item.actionHash, "allow");
		await expectSoon(async () => o.route.calls, (calls) => calls === 1, "the page press reached the start");
		await o.telegramMessage(`/allow ${code}`);
		await waitFor(500);
		expect(o.route.calls).toBe(1);
		release();
		await pressed;
		await started(o);
		await waitFor(500);
		expect(o.route.calls).toBe(1);
		expect(processes()).toBe(1);
	});

	it("replies with the reason of a failed start, and keeps the item for a new press", async () => {
		const { o, code } = await held();
		o.route.reason = `fake: the studio is full ${VALUES.DB_PASSWORD}`;
		await o.telegramMessage(`/allow ${code}`);
		const sent = await expectSoon(async () => o.telegram.sent, (all) => all.some((message) => message.text.includes("the studio is full")), "the reply says why");
		expect(sent.some((message) => message.text.includes(VALUES.DB_PASSWORD!))).toBe(false);
		expect(await o.grants()).toHaveLength(1);
		o.route.reason = undefined;
		await o.telegramMessage(`/allow ${code}`);
		await started(o);
		expect(processes()).toBe(1);
	});
});

describe("a team lead of a grant item that a Telegram message started", { timeout: 40_000 }, () => {
	const scene = heldStartScene(fakeProcesses);
	type Scene = Awaited<ReturnType<typeof scene.open>>;

	/** The orchestrator answers a web message about the new team lead, so that answer is a message of its job. */
	async function jobMessageTo(o: Scene, chat: number) {
		await expectSoon(async () => processes(), (count) => count === 1, "the team lead started");
		await waitFor(800);
		const before = sentTo(o.telegram.sent, chat).length;
		await o.sayAbout(o.host.teamLeads()[0]!.childId, "how far is it?");
		return async () => sentTo(o.telegram.sent, chat).slice(before);
	}

	it.each(["the page", "/allow"])("belongs to that chat after Allow by %s: its messages reach it", async (how) => {
		const o = await scene.open({ telegram: {} });
		await o.sayOnTelegram("fix it.", ORIGIN, { task: GRANT_TASK });
		const item = await o.grant();
		if (how === "the page") await o.press(item.actionHash, "allow");
		else await o.telegramMessage(`/allow ${codeOf(item)}`, {}, ENGINEER, ORIGIN);
		const later = await jobMessageTo(o, ORIGIN);
		await expectSoon(later, (texts) => texts.length >= 1, "the message about the team lead reached the chat", 5_000);
	});

	it("belongs to no chat after a page Allow of an item from a web turn", async () => {
		const o = await scene.open({ telegram: {} });
		await o.sayOnTelegram("hello.", ORIGIN);
		await o.say("fix it.", { task: GRANT_TASK });
		await o.press((await o.grant()).actionHash, "allow");
		const later = await jobMessageTo(o, ORIGIN);
		await waitFor(1_000);
		expect(await later()).toEqual([]);
	});
});

describe("/allow on an item that is no grant item", { timeout: 40_000 }, () => {
	let opened: Awaited<ReturnType<typeof openJobHost>> | undefined;
	afterEach(async () => {
		await opened?.close();
		opened = undefined;
	});

	it("presses nothing: a held steer of the orchestrator stays", async () => {
		const fake = fakeTelegramApi();
		const o = await openJobHost({ storeFile, api: fake.api, allow: new Set([ENGINEER]), replyAsk: true, onStop: (stop) => ({ name: "steer_team_lead", args: { childId: stop.childId, text: REPLY_TEXT } }) });
		opened = o;
		fake.push(textUpdate(9501, ENGINEER, `${GOAL_INTRO}Fix it.`, CHAT));
		await expectSoon(async () => sentTo(fake.sent, CHAT), (texts) => texts.length >= 1, "the goal was answered");
		await o.laterStop();
		const state = await expectSoon(() => o.state(), (found) => found.attention.length === 1, "the steer item opened");
		const item = state.attention[0] as unknown as { number: number; actionHash: string };
		fake.push(textUpdate(9502, ENGINEER, `/allow ${item.number}-${item.actionHash.slice(0, 8)}`, CHAT));
		await settle(600);
		expect(o.fake.steered).toEqual([]);
		expect((await o.state()).attention).toHaveLength(1);
	});
});
