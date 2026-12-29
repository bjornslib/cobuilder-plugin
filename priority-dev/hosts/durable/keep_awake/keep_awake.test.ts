import { existsSync } from "node:fs";
import { stat, utimes } from "node:fs/promises";
import { describe, expect, it, onTestFinished } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { ENGINEER_ENTRY } from "../engineer_channels/engineer_input.ts";
import { AGENT_SETTLED, AGENT_STARTED, awakeHosts, HOUR, MINUTE, NOT_WAITING, sceneFolder, testClock } from "../test_support/keep_awake_scene.ts";
import { fakeTelegramApi, loadServeTelegram, type TelegramUpdate, textUpdate } from "../test_support/telegram_channel_modules.ts";
import { isIdle, waitUntil } from "../test_support/transcript_reader.ts";

// Slice 37 of priority-dev-board: the Durable host writes the beat file while the team needs the machine. Work and the engineer's messages.

const TIMEOUT = 60_000;
const ENGINEER = 4242;
const awakeHost = awakeHosts({ open: fakeOpenProcess, opened, reset: resetOpened });

/** A new host with its keeper. */
async function scene(output: object = NOT_WAITING) {
	const clock = testClock();
	const run = await awakeHost({ dir: await sceneFolder(), clock, output });
	const awake = await run.keepAwake();
	return { clock, run, awake };
}

describe("keepAwake: the timer", { timeout: TIMEOUT }, () => {
	it("checks each minute, and close cancels the check", async () => {
		const { awake } = await scene();
		expect(awake.timer.ms).toBe(MINUTE);
		await awake.keeper.close();
		expect(awake.timer.cancelled).toBe(true);
	});

	it("writes nothing for an idle host, and its start alone writes nothing", async () => {
		const { awake, run } = await scene();
		expect(existsSync(awake.beatFile)).toBe(false);
		await run.startLead();
		expect(await awake.tick()).toBe(false);
	});

	it("moves the modification time of an existing beat file at each check that needs the machine", async () => {
		const { awake, run } = await scene();
		await run.startLead();
		run.processOf().emitStdout(AGENT_STARTED);
		await awake.timer.run();
		const old = new Date("2000-01-01T00:00:00Z");
		await utimes(awake.beatFile, old, old);
		await awake.timer.run();
		expect((await stat(awake.beatFile)).mtimeMs).toBeGreaterThan(old.getTime());
	});
});

describe("keepAwake: a team lead turn", { timeout: TIMEOUT }, () => {
	it("writes through a turn of any length, and keeps writing for 2 hours after its process exits", async () => {
		const { awake, run, clock } = await scene();
		await run.startLead();
		run.processOf().emitStdout(AGENT_STARTED);
		expect(await awake.tick()).toBe(true);
		clock.advance(10 * HOUR);
		expect(await awake.tick()).toBe(true);

		run.processOf().exit(1);
		await run.processOf().exited;
		clock.advance(2 * HOUR - MINUTE);
		expect(await awake.tick()).toBe(true);
		clock.advance(2 * MINUTE);
		expect(await awake.tick()).toBe(false);
	});

	it("ends the turn at the stopped signal", async () => {
		const { awake, run, clock } = await scene();
		await run.startLead();
		run.processOf().emitStdout(AGENT_STARTED);
		expect(await awake.tick()).toBe(true);
		run.processOf().emitStdout(AGENT_SETTLED);
		await waitUntil(async () => run.host.teamLeads()[0]?.lastStopAt, (at) => at !== undefined);
		await run.idle();
		clock.advance(2 * HOUR + MINUTE);
		expect(await awake.tick()).toBe(false);
	});

	it("counts a turn that started and stopped between two checks as last work", async () => {
		const { awake, run, clock } = await scene();
		await run.startLead();
		await run.runTurn();
		clock.advance(2 * HOUR - MINUTE);
		expect(await awake.tick()).toBe(true);
		clock.advance(2 * MINUTE);
		expect(await awake.tick()).toBe(false);
	});
});

describe("keepAwake: the orchestrator and the engineer", { timeout: TIMEOUT }, () => {
	it("writes while a run of the orchestrator is in progress, and stops 2 hours after it", async () => {
		const { awake, run, clock } = await scene();
		run.model.hold();
		await admitHostInput(run.host.harness, run.host.orchestratorId, "A note for you", "note-1");
		await waitUntil(() => isIdle(run.host.harness, run.host.orchestratorId), (idle) => !idle);
		expect(await awake.tick()).toBe(true);
		clock.advance(10 * HOUR);
		expect(await awake.tick()).toBe(true);
		run.model.release();
		await run.idle();
		clock.advance(2 * HOUR + MINUTE);
		expect(await awake.tick()).toBe(false);
	});

	it("writes for 2 hours after a message of the engineer, also when its run ended before the check", async () => {
		const { awake, run, clock } = await scene();
		expect(await awake.tick()).toBe(false);
		await admitHostInput(run.host.harness, run.host.orchestratorId, "Web answer: stay with it", "answer-1", ENGINEER_ENTRY);
		await run.idle();
		expect(await awake.tick()).toBe(true);
		clock.advance(2 * HOUR - MINUTE);
		expect(await awake.tick()).toBe(true);
		clock.advance(2 * MINUTE);
		expect(await awake.tick()).toBe(false);
		expect(existsSync(awake.beatFile)).toBe(false);
	});

	it("writes for 2 hours after a message that the engineer forwards on Telegram", async () => {
		const { awake, run, clock } = await scene();
		expect(await awake.tick()).toBe(false);
		const fake = fakeTelegramApi();
		const gateway = await (await loadServeTelegram())({ host: run.host, api: fake.api, allow: new Set([ENGINEER]), log: () => {} });
		onTestFinished(() => gateway.close());
		const update = textUpdate(6001, ENGINEER, "Look at this report.");
		fake.push({ ...update, message: { ...update.message!, forward_origin: { type: "user" } } } as TelegramUpdate);
		await waitUntil(
			async () => fake.sent,
			(sent) => sent.length >= 1,
		);
		await run.idle();
		expect(await awake.tick()).toBe(true);
		clock.advance(2 * HOUR - MINUTE);
		expect(await awake.tick()).toBe(true);
		clock.advance(2 * MINUTE);
		expect(await awake.tick()).toBe(false);
	});
});
