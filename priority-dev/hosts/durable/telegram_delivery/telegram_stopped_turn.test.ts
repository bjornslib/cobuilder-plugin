// A turn that the refused call guard ends, and Telegram: the engineer gets one message that names the tool, where a normal reply would go.
// A real host, the real web page, and the Telegram gateway over the fake Telegram port, with a scripted model that repeats a failing call.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createModels } from "@earendil-works/pi-ai/models";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Call, repeatingCallModel, times } from "../test_support/repeating_call_model.ts";
import { fakeTelegramApi, textUpdate } from "../test_support/telegram_channel_modules.ts";
import { expectSoon, openJobHost, sentTo, type TelegramSetting, userUpdate } from "../test_support/telegram_delivery_modules.ts";
import { isIdle } from "../test_support/transcript_reader.ts";

const ENGINEER = 4242;
const OTHER = 777;
const TOOL = "session_transcript";
const LOOP = times(12, { name: TOOL, args: { childId: "nobody" } });
const START: Call = { name: "start_team_lead", args: { task: "make the reader queue tests pass" } };
const SCENE = { timeout: 40_000 };
// A real wait: a test that shows no further send has no event to wait for, and the host runs on the real clock.
const settle = () => new Promise((resolve) => setTimeout(resolve, 700));

let dir: string;
let storeFile: string;
const hosts: { close(): Promise<void> }[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "telegram-stopped-turn-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const host of hosts.splice(0)) await host.close();
	await rm(dir, { recursive: true, force: true });
});

async function open(setting?: TelegramSetting) {
	const model = repeatingCallModel();
	const models = createModels();
	models.setProvider(model.faux.provider);
	const telegram = fakeTelegramApi();
	const o = await openJobHost({ storeFile, api: telegram.api, allow: new Set([ENGINEER, OTHER]), onStop: () => "unused", models, ...(setting === undefined ? {} : { setting }) });
	hosts.push(o);
	return { ...o, model, telegram };
}

type Opened = Awaited<ReturnType<typeof open>>;

/** Run `input`, whose turn makes `calls`, and wait until the orchestrator made `requests` more requests and has no run. */
async function turn(o: Opened, calls: (Call | Call[])[], input: () => unknown, requests: number): Promise<void> {
	const before = o.model.state.requests;
	o.model.play(calls);
	await input();
	await expectSoon(
		async () => o.model.state.requests >= before + requests && (await isIdle(o.host.harness, o.host.orchestratorId)),
		(done) => done,
		"the turn ends",
	);
	expect(o.model.state.requests - before).toBe(requests);
}

/** A turn that the guard ends: 5 requests. */
const stoppedTurn = (o: Opened, input: () => unknown) => turn(o, LOOP, input, 5);
const onTelegram = (o: Opened, updateId: number) => () => o.telegram.push(textUpdate(updateId, ENGINEER, "Read the transcript."));
const sends = (o: Opened, chat: number) =>
	expectSoon(
		async () => sentTo(o.telegram.sent, chat),
		(texts) => texts.length >= 1,
		`a message reaches chat ${chat}`,
	);
const stoppedNotice = (chat: number) => ({ chat_id: chat, text: expect.stringContaining(TOOL) });

describe("a turn from a Telegram message that the guard ends", SCENE, () => {
	it("sends the engineer one message that names the tool, in the chat of his message", async () => {
		const o = await open();
		await stoppedTurn(o, onTelegram(o, 8001));
		await sends(o, ENGINEER);
		await settle();
		expect(o.telegram.sent).toEqual([stoppedNotice(ENGINEER)]);
	});

	it("sends the later report on a team lead that the stopping tool round started to the chat of his message", async () => {
		const o = await open();
		// One round: the lead starts, and the 5 refused calls after it end the turn. The result of the start is after the answer of the turn.
		await turn(o, [[START, ...LOOP.slice(0, 5)]], onTelegram(o, 8001), 1);
		await sends(o, ENGINEER);
		await turn(o, [], () => o.fake.stop("m4"), 1);
		await settle();
		expect(o.telegram.sent).toEqual([stoppedNotice(ENGINEER), { chat_id: ENGINEER, text: "Script done" }]);
	});

	it("after a restart of the host sends it no second time, and a later stopped turn gets its own message", async () => {
		const first = await open();
		await stoppedTurn(first, onTelegram(first, 8001));
		await sends(first, ENGINEER);
		await first.close();

		const again = await open();
		await settle();
		await stoppedTurn(again, onTelegram(again, 8002));
		await sends(again, ENGINEER);
		await settle();
		expect(again.telegram.sent).toEqual([stoppedNotice(ENGINEER)]);
	});

	it("with --telegram-all-jobs sends one message to the named user", async () => {
		const o = await open({ allJobs: true, username: "bjorn_u" });
		await stoppedTurn(o, () => o.telegram.push(userUpdate(8001, ENGINEER, "bjorn_u", "Read the transcript.", ENGINEER)));
		await sends(o, ENGINEER);
		await settle();
		expect(o.telegram.sent).toEqual([stoppedNotice(ENGINEER)]);
	});

	it("with --telegram-all-jobs answers another sender in his own chat only, as a normal reply does", async () => {
		const o = await open({ allJobs: true, username: "bjorn_u" });
		await turn(o, [], () => o.telegram.push(userUpdate(8001, ENGINEER, "bjorn_u", "Hello.", ENGINEER)), 1);
		await sends(o, ENGINEER);
		await stoppedTurn(o, () => o.telegram.push(userUpdate(8002, OTHER, "other_u", "Read the transcript.", OTHER)));
		await sends(o, OTHER);
		await settle();
		expect(o.telegram.sent).toEqual([{ chat_id: ENGINEER, text: "Script done" }, stoppedNotice(OTHER)]);
	});
});

describe("a turn from the web page or from a team lead stop that the guard ends", SCENE, () => {
	it("sends nothing to Telegram for a job from the web page", async () => {
		const o = await open();
		await turn(o, [START], () => o.write("Start the job.", "w1"), 2);
		await stoppedTurn(o, () => o.write("Read the transcript.", "w2"));
		await stoppedTurn(o, () => o.fake.stop("m4"));
		await settle();
		expect(o.telegram.sent).toEqual([]);
	});

	it("sends one message to the chat of the job when the stop is of a job from Telegram", async () => {
		const o = await open();
		await turn(o, [START], onTelegram(o, 8001), 2);
		await sends(o, ENGINEER);
		await stoppedTurn(o, () => o.fake.stop("m4"));
		await settle();
		expect(o.telegram.sent).toEqual([{ chat_id: ENGINEER, text: "Script done" }, stoppedNotice(ENGINEER)]);
	});

	it("with --telegram-all-jobs sends one message of a web turn to the named user", async () => {
		const o = await open({ allJobs: true, username: "bjorn_u" });
		await turn(o, [], () => o.telegram.push(userUpdate(8001, ENGINEER, "bjorn_u", "Hello.", ENGINEER)), 1);
		await sends(o, ENGINEER);
		await stoppedTurn(o, () => o.write("Read the transcript.", "w1"));
		await settle();
		expect(o.telegram.sent).toEqual([{ chat_id: ENGINEER, text: "Script done" }, stoppedNotice(ENGINEER)]);
	});
});
