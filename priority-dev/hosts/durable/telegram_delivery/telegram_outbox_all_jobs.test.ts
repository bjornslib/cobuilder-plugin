import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GOAL_INTRO } from "../test_support/goal_model.ts";
import type { SeenStop } from "../test_support/steering_model.ts";
import { fakeTelegramApi, loadTelegramBotApi, type TelegramUpdate, textUpdate } from "../test_support/telegram_channel_modules.ts";
import { expectSoon, openJobHost, sentTo, type StopAnswer, type TelegramSetting, userUpdate } from "../test_support/telegram_delivery_modules.ts";

// Slice 23, Telegram follows a job: the setting --telegram-all-jobs <username>. Every message to the engineer goes to the chat of that username,
// which the host learns from an update of that user and keeps in the store. Until then the messages wait, and they go in order when it is known.
// Also: the bot token is in no store row and no log line. The tests run offline, as telegram_outbox.test.ts does.

const BJORN = 4242;
const BJORN_CHAT = 5151;
const GOAL = "make the reader queue tests pass";
const FIRST = "Escalate: ask the engineer for the branch-1f0a";
const SECOND = "Escalate: ask the engineer for the budget-2e9b";
const ALL_JOBS: TelegramSetting = { allJobs: true, username: "bjorn_u" };
const TOKEN = "123456:fake-bot-token-must-never-show-9d1f";
const SCENE = { timeout: 40_000 };
// A real wait: a test that shows no send has no event to wait for, and the host runs on the real clock.
const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let dir: string;
let storeFile: string;
const hosts: { close(): Promise<void> }[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "telegram-all-jobs-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const host of hosts.splice(0)) await host.close();
	await rm(dir, { recursive: true, force: true });
});

async function open(onStop: (stop: SeenStop, index: number) => StopAnswer, setting: TelegramSetting = ALL_JOBS) {
	const telegram = fakeTelegramApi();
	const o = await openJobHost({ storeFile, api: telegram.api, allow: new Set([BJORN]), onStop, setting });
	hosts.push(o);
	return { ...o, telegram };
}

type Opened = Awaited<ReturnType<typeof open>>;

/** A job from the web page, with one stop answered by `FIRST` and a later stop answered by `SECOND`. */
async function webJobWithTwoAnswers(o: Pick<Opened, "write" | "fake" | "state" | "laterStop">): Promise<void> {
	await o.write(`${GOAL_INTRO}${GOAL}`, "g1");
	await expectSoon(
		async () => o.fake.started,
		(started) => started.length >= 1,
		"the web goal started the job",
	);
	await o.fake.stop("m4");
	await expectSoon(
		() => o.state(),
		(state) => state.messages.some((message) => message.text.includes(FIRST)),
		"the first answer shows on the page",
	);
	await o.laterStop();
	await expectSoon(
		() => o.state(),
		(state) => state.messages.some((message) => message.text.includes(SECOND)),
		"the second answer shows on the page",
	);
}

const twoAnswers = (_stop: SeenStop, index: number) => (index === 0 ? FIRST : SECOND);

describe("--telegram-all-jobs bjorn_u", SCENE, () => {
	it("holds the messages of a web job until bjorn_u writes, then sends them to his chat in order, each once", async () => {
		const o = await open(twoAnswers);
		await webJobWithTwoAnswers(o);
		await settle(300);
		expect(o.telegram.sent, "no chat of bjorn_u is known yet").toEqual([]);
		o.telegram.push(userUpdate(9001, BJORN, "Bjorn_U", "I am here.", BJORN_CHAT));
		await expectSoon(
			async () => sentTo(o.telegram.sent, BJORN_CHAT),
			(found) => found.some((text) => text.includes(SECOND)),
			"the held messages reach the chat of bjorn_u",
		);
		await settle(500);
		const sent = sentTo(o.telegram.sent, BJORN_CHAT);
		expect(sent.filter((text) => text.includes(FIRST))).toHaveLength(1);
		expect(sent.filter((text) => text.includes(SECOND))).toHaveLength(1);
		expect(sent.findIndex((text) => text.includes(FIRST))).toBeLessThan(sent.findIndex((text) => text.includes(SECOND)));
		expect(sent.filter((text) => text.includes("Heard")), "the answer to his input goes once").toHaveLength(1);
	});

	it("still knows the chat of bjorn_u after a restart on the same store", async () => {
		const first = await open(() => FIRST);
		first.telegram.push(userUpdate(9002, BJORN, "bjorn_u", "Hello.", BJORN_CHAT));
		await expectSoon(
			async () => sentTo(first.telegram.sent, BJORN_CHAT),
			(found) => found.some((text) => text.includes("Heard")),
			"the answer to bjorn_u reaches his chat",
		);
		await settle(300);
		await first.close();

		const again = await open(() => SECOND);
		await again.write(`${GOAL_INTRO}${GOAL}`, "g2");
		await expectSoon(
			async () => again.fake.started,
			(started) => started.length >= 1,
			"the web goal started the job",
		);
		await again.fake.stop("m4");
		const texts = await expectSoon(
			async () => sentTo(again.telegram.sent, BJORN_CHAT),
			(found) => found.some((text) => text.includes(SECOND)),
			"the answer after the restart reaches the chat of bjorn_u with no new update from him",
		);
		expect(texts.filter((text) => text.includes(SECOND))).toHaveLength(1);
		expect(texts.filter((text) => text.includes("Heard")), "nothing that went before goes again").toEqual([]);
	});

	it("without the setting, a web job sends nothing even after bjorn_u wrote", async () => {
		const o = await open(twoAnswers, { allJobs: false });
		o.telegram.push(userUpdate(9003, BJORN, "bjorn_u", "Hello.", BJORN_CHAT));
		await expectSoon(
			async () => o.telegram.sent,
			(sent) => sent.length >= 1,
			"the answer to bjorn_u goes back",
		);
		await webJobWithTwoAnswers(o);
		await settle(500);
		expect(typeof o.gateway.notifier?.send, "the Telegram gateway has a notifier").toBe("function");
		expect(o.telegram.sent.filter((message) => message.text.includes(FIRST) || message.text.includes(SECOND))).toEqual([]);
	});
});

/** The bytes of every file of the temp folder (the store, and its -wal and -shm files), as one text. */
async function storeBytes(): Promise<string> {
	const files = await readdir(dir);
	const texts = await Promise.all(files.map((file) => readFile(join(dir, file)).then((bytes) => bytes.toString("latin1"))));
	return texts.join("\n");
}

/** A fake fetch for the real port. getUpdates gives `updates` once, then []. A sendMessage whose body holds `failOn` fails with the URL in its error. */
function botFetch(updates: TelegramUpdate[], failOn?: string) {
	const sent: string[] = [];
	let pending = [...updates];
	const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
		const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
		const body = typeof init?.body === "string" ? init.body : "";
		if (url.includes("/getUpdates")) {
			const result = pending;
			pending = [];
			if (result.length === 0) await settle(30);
			return new Response(JSON.stringify({ ok: true, result }), { status: 200 });
		}
		if (failOn !== undefined && body.includes(failOn)) throw new TypeError(`fetch failed for ${url}`, { cause: new Error(`connect ECONNREFUSED ${url}`) });
		sent.push(body);
		return new Response(JSON.stringify({ ok: true, result: { message_id: sent.length } }), { status: 200 });
	}) as typeof fetch;
	return { fetch: fetchFn, sent };
}

describe("the bot token", SCENE, () => {
	it("is in no store row and no log line after the chat of bjorn_u is learned and a held message goes", async () => {
		const telegramBotApi = await loadTelegramBotApi();
		const bot = botFetch([userUpdate(9010, BJORN, "bjorn_u", "Hello.", BJORN_CHAT)]);
		const o = await openJobHost({ storeFile, api: telegramBotApi({ token: TOKEN, fetch: bot.fetch }), allow: new Set([BJORN]), onStop: twoAnswers, setting: ALL_JOBS });
		hosts.push(o);
		await webJobWithTwoAnswers(o);
		const bodies = await expectSoon(
			async () => bot.sent,
			(sent) => sent.some((body) => body.includes(SECOND)),
			"the second answer goes through the Bot API",
		);
		expect(bodies.some((body) => body.includes(SECOND) && body.includes(String(BJORN_CHAT)))).toBe(true);
		await o.close();
		expect(await storeBytes()).not.toContain(TOKEN);
		expect(await storeBytes()).not.toContain("fake-bot-token");
		expect(o.logged.join("\n")).not.toContain("fake-bot-token");
	});

	it("is in no log line when a send of the outbox fails with the URL in its error, and the failure is logged", async () => {
		const telegramBotApi = await loadTelegramBotApi();
		const bot = botFetch([textUpdate(9020, BJORN, `${GOAL_INTRO}${GOAL}`, BJORN_CHAT)], FIRST);
		const o = await openJobHost({ storeFile, api: telegramBotApi({ token: TOKEN, fetch: bot.fetch }), allow: new Set([BJORN]), onStop: () => FIRST });
		hosts.push(o);
		await expectSoon(
			async () => o.fake.started,
			(started) => started.length >= 1,
			"the Telegram goal started the job",
		);
		await o.fake.stop("m4");
		const logged = await expectSoon(
			async () => o.logged,
			(lines) => lines.length >= 1,
			"the failed send of the outbox is logged",
		);
		expect(logged.join("\n")).not.toContain("fake-bot-token");
	});
});
