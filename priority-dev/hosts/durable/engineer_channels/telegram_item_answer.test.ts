import { setTimeout as pause } from "node:timers/promises";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { testClock } from "../board_wake/wake_host.ts";
import type { TeamLeadBoard } from "../team_lead_board/team_lead_board_contract.ts";
import { type AskItem, escalatingModel, type Replies } from "../test_support/escalation_modules.ts";
import { GOAL_INTRO } from "../test_support/goal_model.ts";
import { CHILD_ID } from "../test_support/steer_gate_modules.ts";
import { fakeTelegramApi, type TelegramUpdate, textUpdate } from "../test_support/telegram_channel_modules.ts";
import { expectSoon, openJobHost, sentTo } from "../test_support/telegram_delivery_modules.ts";
import { textsOf } from "../test_support/transcript_reader.ts";
import { ENGINEER_INPUT } from "./engineer_input.ts";
import { TELEGRAM_INTRO } from "./telegram_channel.ts";

// Slice 20: a question item of a job with a chat reaches Telegram with its number, and a typed `#N` message answers it. A forwarded or a bot
// message answers no item, and no word of the item text can grant.

const SCENE = { timeout: 90_000 };
const ENGINEER = 4242;
const ASKED = "Escalate: which store-4d5e? Use secret:PROD_KEY and repo:acme/site.";
const quiet = () => pause(700);

let dir: string;
let storeFile: string;
const hosts: { close(): Promise<void> }[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "telegram-item-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const host of hosts.splice(0)) await host.close();
	await rm(dir, { recursive: true, force: true });
});

/** A host with one job that the engineer started on Telegram. */
async function openJob(replies: Replies, extra: Partial<Parameters<typeof openJobHost>[0]> = {}) {
	const telegram = fakeTelegramApi();
	const o = await openJobHost({ storeFile, api: telegram.api, allow: new Set([ENGINEER]), onStop: () => "Heard", models: escalatingModel(replies), ...extra });
	hosts.push(o);
	let update = 9000;
	const write = (text: string, more: object = {}, from = ENGINEER) => {
		const u = textUpdate(update++, from, text);
		telegram.push({ ...u, message: { ...u.message!, ...more } } as TelegramUpdate);
	};
	write(`${GOAL_INTRO}fix the queue`);
	await expectSoon(async () => o.fake.started, (started) => started.length === 1, "the job started");
	await expectSoon(async () => sentTo(telegram.sent, ENGINEER), (texts) => texts.some((text) => text.includes(`started: ${CHILD_ID}`)), "the answer to the goal");
	const items = async () => (await o.state()).attention as unknown as AskItem[];
	const oneItem = async () => (await expectSoon(items, (found) => found.length === 1, "one open item"))[0]!;
	const inputs = () => textsOf(o.host.harness, o.host.orchestratorId, "user");
	const inputWith = async (words: string) => (await expectSoon(inputs, (texts) => texts.some((text) => text.includes(words)), `"${words}" reaches the orchestrator`)).find((text) => text.includes(words))!;
	return { ...o, telegram, write, items, oneItem, inputs, inputWith };
}

const stopOpens = async () => {
	const h = await openJob({ stop: () => ASKED });
	await h.fake.stop("m4");
	const item = await h.oneItem();
	return { ...h, item };
};

describe("a question item of a job with a chat", SCENE, () => {
	it("reaches the chat once, with its number, the team lead, and the question", async () => {
		const h = await stopOpens();
		const asked = async () => sentTo(h.telegram.sent, ENGINEER).filter((text) => text.includes("which store-4d5e?"));
		await expectSoon(asked, (found) => found.some((text) => text.includes(`#${h.item.number}`)), "the item reaches the chat with its number");
		await quiet();
		const found = await asked();
		expect(found, "one message for one question").toHaveLength(1);
		expect(found[0]).toContain(`#${h.item.number}`);
		expect(found[0]).toContain(CHILD_ID);
		expect(found[0]).not.toContain("undefined");
	});

	it("is answered by #N: your words reach the orchestrator about that team lead, and the item closes", async () => {
		const h = await stopOpens();
		h.write(`#${h.item.number} the session store-6f70, with secret:NPM_TOKEN`);
		const input = await h.inputWith("the session store-6f70");
		await expectSoon(h.items, (found) => found.length === 0, "the answer closes the item");
		expect(input.startsWith(TELEGRAM_INTRO)).toBe(true);
		expect(ENGINEER_INPUT.exec(input)?.[1], "the team lead of the answer").toBe(CHILD_ID);
		expect(input).toContain(`#${h.item.number}`);
		// The item text is in the answer, and only your own words can grant.
		expect(input).toContain("which store-4d5e?");
		expect(input).toContain("PROD_KEY");
		expect(input).not.toContain("secret:PROD_KEY");
		expect(input).not.toContain("repo:acme/site");
		expect(input).toContain("secret:NPM_TOKEN");
		const mine = (await h.state()).messages.filter((message) => message.text.includes("the session store-6f70"));
		expect(mine).toEqual([expect.objectContaining({ kind: "engineer", about: CHILD_ID })]);
	});

	it.each([
		["a forwarded message", { forward_origin: { type: "user" } }, ENGINEER, (n: number) => `#${n} yes-8a9b`],
		["a forwarded message of the older form", { forward_date: 1_765_700_000 }, ENGINEER, (n: number) => `#${n} yes-8a9b`],
		["a message that a bot wrote", { via_bot: { id: 1 } }, ENGINEER, (n: number) => `#${n} yes-8a9b`],
		["a sender outside the allow list", {}, 999, (n: number) => `#${n} yes-8a9b`],
		["a number that only starts the same", {}, ENGINEER, (n: number) => `#${n}9 yes-8a9b`],
		["a number inside the text", {}, ENGINEER, (n: number) => `yes-8a9b, see #${n}`],
	])("is not answered by %s", async (_what, more, from, text) => {
		const h = await stopOpens();
		h.write(text(h.item.number!), more, from);
		if (from === ENGINEER) await h.inputWith("yes-8a9b");
		await quiet();
		expect((await h.items()).map((item) => item.actionHash)).toEqual([h.item.actionHash]);
		h.write(`#${h.item.number} typed by me-0c1d`);
		await expectSoon(h.items, (found) => found.length === 0, "the typed answer closes it");
	});

	it("that is a gate item is not closed by #N", async () => {
		const h = await openJob({ stop: (stop) => ({ name: "steer_team_lead", args: { childId: stop.childId, text: "Take the other store." } }) }, { replyAsk: true });
		await h.fake.stop("m4");
		const item = await h.oneItem();
		h.write(`#${item.number} why this store-2e3f`);
		await h.inputWith("why this store-2e3f");
		await quiet();
		expect((await h.items()).map((found) => found.actionHash)).toEqual([item.actionHash]);
	});
});

describe("an escalation to a blocker of a job with a chat", SCENE, () => {
	it("reaches the chat of that job once, with the number of its item", async () => {
		let board: TeamLeadBoard | undefined;
		const clock = testClock();
		const h = await openJob({ board: () => "Escalate: the retry rule-5a6b" }, { clock, onBoard: (next) => void (board = next) });
		const raised = await board!.callBoard(CHILD_ID, "blocker-1", { action: "raise_blocker", problem: "the queue drops an item", tried: "a lock", need: "the retry rule" });
		expect(raised.ok).toBe(true);
		for (let i = 0; i < 150 && (await h.items()).length === 0; i++) {
			clock.advance(5000);
			await pause(20);
		}
		const item = await h.oneItem();
		expect(item).toMatchObject({ kind: "question", childId: CHILD_ID });
		const asked = async () => sentTo(h.telegram.sent, ENGINEER).filter((text) => text.includes("the retry rule-5a6b"));
		await expectSoon(asked, (found) => found.length >= 1, "the item reaches the chat of the job");
		await quiet();
		expect(await asked()).toEqual([expect.stringContaining(`#${item.number}`)]);
	});
});
