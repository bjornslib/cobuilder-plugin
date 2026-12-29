import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { engineerMessages, readEntries } from "../telegram_delivery/engineer_message.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeRoute, loadStartOversightHost } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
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
