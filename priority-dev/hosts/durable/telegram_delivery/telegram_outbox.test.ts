import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GOAL_INTRO } from "../test_support/goal_model.ts";
import { CHILD_ID } from "../test_support/steer_gate_modules.ts";
import type { SeenStop } from "../test_support/steering_model.ts";
import { fakeTelegramApi, textUpdate } from "../test_support/telegram_channel_modules.ts";
import { expectSoon, openJobHost, sentTo, type StopAnswer, TELEGRAM_TEXT_LIMIT } from "../test_support/telegram_delivery_modules.ts";

// Slice 23, Telegram follows a job. The engineer starts a job on Telegram: the orchestrator calls start_team_lead while it answers his input.
// Each later message about that job goes to his chat once. A job from the web page sends nothing. The tests run offline: the fake route, the fake
// machine, a scripted orchestrator model, the real web page, and the Telegram gateway over the fake Telegram port.

const ENGINEER = 4242;
const CHAT = 4242;
const GOAL = "make the reader queue tests pass";
const ESCALATE = "Escalate: ask the engineer for the sort order-7e21";
const LATER = "The team lead reports the tests pass-3b90";
const STEER = "Take the session store-a51c";
const SCENE = { timeout: 40_000 };
// A real wait: a test that shows no second send has no event to wait for, and the host runs on the real clock.
const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let dir: string;
let storeFile: string;
const hosts: { close(): Promise<void> }[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "telegram-outbox-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const host of hosts.splice(0)) await host.close();
	await rm(dir, { recursive: true, force: true });
});

async function open(onStop: (stop: SeenStop, index: number) => StopAnswer, replyAsk = false) {
	const telegram = fakeTelegramApi();
	const o = await openJobHost({ storeFile, api: telegram.api, allow: new Set([ENGINEER]), onStop, replyAsk });
	hosts.push(o);
	return { ...o, telegram };
}

type Opened = Awaited<ReturnType<typeof open>>;

/** The engineer gives the goal on Telegram, and the orchestrator answers it once (slice 15). */
async function goalOnTelegram(o: Opened, updateId = 8001): Promise<void> {
	o.telegram.push(textUpdate(updateId, ENGINEER, `${GOAL_INTRO}${GOAL}`, CHAT));
	await expectSoon(
		async () => sentTo(o.telegram.sent, CHAT),
		(texts) => texts.some((text) => text.includes(`started: ${CHILD_ID}`)),
		"the answer to the Telegram goal reaches the chat",
	);
	expect(o.fake.started, "the orchestrator started the job while it answered the Telegram input").toEqual([GOAL]);
}

const sentWith = (o: Opened, chat: number, part: string) => sentTo(o.telegram.sent, chat).filter((text) => text.includes(part));
const expectSent = (o: Opened, chat: number, part: string) =>
	expectSoon(
		async () => sentWith(o, chat, part),
		(found) => found.length >= 1,
		`a message with "${part.slice(0, 40)}" reaches chat ${chat}`,
	);

describe("a job that the engineer starts on Telegram", SCENE, () => {
	it("sends a later orchestrator message about the job to his chat once, and the answer to his input only once", async () => {
		const o = await open(() => LATER);
		await goalOnTelegram(o);
		await o.fake.stop("m4");
		await expectSent(o, CHAT, LATER);
		await settle(500);
		expect(sentWith(o, CHAT, LATER)).toHaveLength(1);
		expect(sentWith(o, CHAT, `started: ${CHILD_ID}`)).toHaveLength(1);
		expect(o.telegram.sent.every((message) => message.chat_id === CHAT)).toBe(true);
	});

	it("sends an Escalate: answer about the job to his chat once", async () => {
		const o = await open(() => ESCALATE);
		await goalOnTelegram(o);
		await o.fake.stop("m4");
		await expectSent(o, CHAT, ESCALATE);
		await settle(500);
		expect(sentWith(o, CHAT, ESCALATE)).toHaveLength(1);
	});

	it("sends a new attention item of the job to his chat once, with the steer text that waits for him", async () => {
		const o = await open((stop) => ({ name: "steer_team_lead", args: { childId: stop.childId, text: STEER } }), true);
		await goalOnTelegram(o);
		await o.fake.stop("m4");
		await expectSoon(
			async () => o.notifications.sent,
			(items) => items.length >= 1,
			"the steer gate opened an item",
		);
		expect(o.notifications.sent).toEqual([expect.objectContaining({ childId: CHILD_ID, verdict: "ASK" })]);
		await expectSent(o, CHAT, STEER);
		await settle(500);
		expect(sentWith(o, CHAT, STEER)).toHaveLength(1);
	});

	it("sends a text over 4096 characters in ordered parts of at most 4096 characters", async () => {
		const marks = Array.from({ length: 900 }, (_, index) => `seg${String(index).padStart(4, "0")}.`);
		const o = await open(() => `Escalate: ${marks.join(" ")}`);
		await goalOnTelegram(o);
		await o.fake.stop("m4");
		await expectSent(o, CHAT, marks.at(-1) as string);
		await settle(300);
		const parts = sentTo(o.telegram.sent, CHAT).filter((text) => !text.includes(`started: ${CHILD_ID}`));
		expect(parts.length).toBeGreaterThanOrEqual(2);
		for (const part of parts) expect(part.length).toBeLessThanOrEqual(TELEGRAM_TEXT_LIMIT);
		const joined = parts.join("\n");
		const at = marks.map((mark) => joined.indexOf(mark));
		expect(at.every((index) => index >= 0)).toBe(true);
		expect(at.every((index, n) => n === 0 || index > (at[n - 1] as number))).toBe(true);
	});
});

describe("a job from the web page", SCENE, () => {
	it("sends nothing to Telegram: no later message, no Escalate: answer, and no attention item, and the web page lists every message", async () => {
		const o = await open((stop, index) => (index === 0 ? { name: "steer_team_lead", args: { childId: stop.childId, text: STEER } } : ESCALATE), true);
		await o.write(`${GOAL_INTRO}${GOAL}`, "g1");
		await expectSoon(
			async () => o.fake.started,
			(started) => started.length >= 1,
			"the web goal started the job",
		);
		await o.fake.stop("m4");
		await expectSoon(
			() => o.state(),
			(state) => state.attention.length >= 1 && state.messages.some((message) => message.text.includes("Steer outcome: blocked")),
			"the blocked steer shows on the page",
		);
		await o.laterStop();
		const state = await expectSoon(
			() => o.state(),
			(found) => found.messages.some((message) => message.text.includes(ESCALATE)),
			"the Escalate: answer shows on the page",
		);
		expect(state.messages.filter((message) => message.kind === "orchestrator-to-engineer" && message.text.includes(ESCALATE))).toHaveLength(1);
		// Slice 20: the Escalate: answer is an item too, so the host hands the gate item and then the question item to the notifier.
		await expectSoon(
			async () => o.notifications.sent,
			(items) => items.length >= 2,
			"the Escalate: answer opened its item",
		);
		expect(o.notifications.sent).toHaveLength(2);
		expect(typeof o.gateway.notifier?.send, "the Telegram gateway has a notifier, and the host hands it the item").toBe("function");
		await settle(500);
		expect(o.telegram.sent).toEqual([]);
	});
});

describe("a restart of the host on the same store", SCENE, () => {
	it("sends no message twice, and still sends a later message of the job to the chat of the job", async () => {
		const first = await open(() => ESCALATE);
		await goalOnTelegram(first);
		await first.fake.stop("m4");
		await expectSent(first, CHAT, ESCALATE);
		await first.close();

		const AFTER = "Escalate: ask the engineer for the budget-c4d8";
		const again = await open(() => AFTER);
		await again.host.startTeamLead(GOAL);
		await again.laterStop();
		await expectSent(again, CHAT, AFTER);
		await settle(500);
		expect(sentTo(again.telegram.sent, CHAT)).toEqual([expect.stringContaining(AFTER)]);
	});
});
