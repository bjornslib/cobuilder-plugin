// --telegram-all-jobs, and a team lead that posts on the board during a turn from Telegram: the engineer gets each answer of the orchestrator once.
// A real host, the real web page, and the Telegram gateway over the fake Telegram port, with a scripted model.
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createModels } from "@earendil-works/pi-ai/models";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { testClock, wakeRequestIds } from "../board_wake/wake_host.ts";
import type { TeamLeadBoard } from "../team_lead_board/team_lead_board_contract.ts";
import { type Call, repeatingCallModel, times } from "../test_support/repeating_call_model.ts";
import { fakeTelegramApi } from "../test_support/telegram_channel_modules.ts";
import { expectSoon, openJobHost, sentTo, userUpdate } from "../test_support/telegram_delivery_modules.ts";
import { isIdle } from "../test_support/transcript_reader.ts";

const ENGINEER = 4242;
const TOOL = "session_transcript";
const REPLY = "The reader queue is fixed.";
const ABOUT_POST = "The team lead reports a finding.";
// A real wait: a test that shows no further send has no event to wait for, and the host runs on the real clock.
const settle = () => new Promise((resolve) => setTimeout(resolve, 700));

let dir: string;
const hosts: { close(): Promise<void> }[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "telegram-board-notice-"));
});

afterEach(async () => {
	for (const host of hosts.splice(0)) await host.close();
	await rm(dir, { recursive: true, force: true });
});

/** One turn from a Telegram message with `script`, where a team lead posts to the orchestrator before the 2nd request is answered. Gives what the engineer got. */
async function turnWithBoardPost(script: (Call | string)[]): Promise<string[]> {
	const storeFile = join(dir, "store.sqlite");
	const model = repeatingCallModel();
	const models = createModels();
	models.setProvider(model.faux.provider);
	const telegram = fakeTelegramApi();
	const clock = testClock();
	let board: TeamLeadBoard | undefined;
	const o = await openJobHost({ storeFile, api: telegram.api, allow: new Set([ENGINEER]), onStop: () => "unused", models, setting: { allJobs: true, username: "bjorn_u" }, clock, onBoard: (next) => void (board = next) });
	hosts.push(o);
	model.state.onRequest = async (request) => {
		if (request !== 2) return;
		const post = await board!.callBoard("team-lead-7", randomUUID(), { action: "post", new_channel_name: "findings", text: "The queue has a second reader.", agents_to_notify: ["/root"] });
		expect(post.ok).toBe(true);
		clock.advance(5000);
		await expectSoon(
			async () => wakeRequestIds(storeFile),
			(ids) => ids.length === 1,
			"the board notice waits for the orchestrator",
		);
	};
	model.play(script);
	telegram.push(userUpdate(8001, ENGINEER, "bjorn_u", "Read the transcript.", ENGINEER));
	await expectSoon(
		async () => (await isIdle(o.host.harness, o.host.orchestratorId)) && sentTo(telegram.sent, ENGINEER).length > 0,
		(done) => done,
		"the turns end and the engineer gets a message",
	);
	await settle();
	expect(wakeRequestIds(storeFile)).toHaveLength(1);
	return sentTo(telegram.sent, ENGINEER);
}

describe("--telegram-all-jobs, and a board post of a team lead during a Telegram turn", { timeout: 40_000 }, () => {
	it("sends the reply of the orchestrator once", async () => {
		const sent = await turnWithBoardPost([{ name: "board", args: { action: "help" } }, REPLY, ABOUT_POST]);
		expect(sent).toEqual([REPLY, ABOUT_POST]);
	});

	it("sends the note of a turn that the guard ends once", async () => {
		const sent = await turnWithBoardPost([...times(5, { name: TOOL, args: { childId: "nobody" } }), ABOUT_POST]);
		expect(sent.filter((text) => text.includes(TOOL))).toHaveLength(1);
		expect(sent.filter((text) => text.includes(ABOUT_POST))).toHaveLength(1);
	});
});
