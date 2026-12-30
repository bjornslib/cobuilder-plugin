import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { closeAttention } from "../attention_notification/attention_item.ts";
import { awakeHosts, DEFAULT_TEST_LIMITS, HOUR, MINUTE, NOT_WAITING, sceneFolder, STEER_STARTED, testClock } from "../test_support/keep_awake_scene.ts";
import { READ_OUTPUT } from "../test_support/process_port.ts";
import { waitUntil } from "../test_support/transcript_reader.ts";

// Slice 37 of priority-dev-board: a wait on the engineer keeps the machine for less than 8 hours since the wait began.
// The last work counts for 2 hours, so each case of a wait looks past that before it reads a result. The end of a wait counts as work.

const TIMEOUT = 60_000;
const awakeHost = awakeHosts({ open: fakeOpenProcess, opened, reset: resetOpened });

/** A host with its keeper, and one team lead that ran one turn and stopped with `output`. */
async function stoppedLead(output: object) {
	const clock = testClock();
	const run = await awakeHost({ dir: await sceneFolder(), clock, output });
	const awake = await run.keepAwake();
	await run.startLead();
	await run.runTurn();
	return { clock, run, awake };
}

describe("keepAwake: a team lead that waits on the engineer", { timeout: TIMEOUT }, () => {
	it.each([
		["needs a human", { ...READ_OUTPUT, stop_kind: "turn_end", needs_human: true }],
		["asks a question", { ...NOT_WAITING, stop_kind: "question" }],
	])("writes for less than 8 hours while the lead %s", async (_name, output) => {
		const { clock, awake } = await stoppedLead(output);
		clock.advance(3 * HOUR);
		expect(await awake.tick()).toBe(true);
		clock.advance(5 * HOUR - MINUTE);
		expect(await awake.tick()).toBe(true);
		clock.advance(2 * MINUTE);
		expect(await awake.tick()).toBe(false);
	});

	it("writes nothing for a stopped lead that waits on nobody", async () => {
		const { clock, awake } = await stoppedLead(NOT_WAITING);
		clock.advance(3 * HOUR);
		expect(await awake.tick()).toBe(false);
	});

	it("ends the wait when a steer reaches the lead, and counts that end as work", async () => {
		const { clock, run, awake } = await stoppedLead(READ_OUTPUT);
		clock.advance(3 * HOUR);
		expect(await awake.tick()).toBe(true);
		const [lead] = run.host.teamLeads();
		const answer = run.host.steering.route.steer(lead!.childId, "continue");
		// The host reads its store before it writes the steer line, and the answer must follow that line.
		// Openrig slice 26: the host also writes a stats line at a stop, so the wait is for the steer line itself.
		await waitUntil(async () => run.processOf().written.join(""), (lines) => lines.includes('"streamingBehavior":"steer"'));
		run.processOf().emitStdout(STEER_STARTED);
		expect(await answer).toBe("queued");
		expect(await awake.tick()).toBe(true);
		clock.advance(2 * HOUR - MINUTE);
		expect(await awake.tick()).toBe(true);
		clock.advance(2 * MINUTE);
		expect(await awake.tick()).toBe(false);
	});

	it("keeps the wait over a host restart", async () => {
		const clock = testClock();
		const dir = await sceneFolder();
		const first = await awakeHost({ dir, clock });
		await first.startLead();
		await first.runTurn();
		await first.close();
		clock.advance(HOUR);
		const second = await awakeHost({ dir, clock });
		const awake = await second.keepAwake();
		clock.advance(2 * HOUR + MINUTE);
		expect(await awake.tick()).toBe(true);
	});
});

describe("keepAwake: an open attention item", { timeout: TIMEOUT }, () => {
	async function openedItem() {
		const clock = testClock();
		const run = await awakeHost({ dir: await sceneFolder(), clock });
		const awake = await run.keepAwake();
		await run.openItem();
		return { clock, run, awake };
	}

	it("writes for less than 8 hours since the item opened", async () => {
		const { clock, awake } = await openedItem();
		clock.advance(3 * HOUR);
		expect(await awake.tick()).toBe(true);
		clock.advance(5 * HOUR - MINUTE);
		expect(await awake.tick()).toBe(true);
		clock.advance(2 * MINUTE);
		expect(await awake.tick()).toBe(false);
	});

	it("ends the wait when the item is closed, and counts that end as work", async () => {
		const { clock, run, awake } = await openedItem();
		clock.advance(3 * HOUR);
		expect(await awake.tick()).toBe(true);
		await closeAttention(run.host.harness, "action-1");
		expect(await awake.tick()).toBe(true);
		clock.advance(2 * HOUR - MINUTE);
		expect(await awake.tick()).toBe(true);
		clock.advance(2 * MINUTE);
		expect(await awake.tick()).toBe(false);
	});

	it("does not start the 8 hours again at a host restart", async () => {
		const clock = testClock();
		const dir = await sceneFolder();
		const first = await awakeHost({ dir, clock });
		await first.openItem();
		await first.close();
		clock.advance(9 * HOUR);
		const second = await awakeHost({ dir, clock });
		const awake = await second.keepAwake();
		expect(existsSync(awake.beatFile)).toBe(false);
	});
});

describe("keepAwake: the check at host start", { timeout: TIMEOUT }, () => {
	it.each([
		["writes the beat file for a wait under the limit", DEFAULT_TEST_LIMITS.whileWaitingMs, true],
		["writes none for a wait over the limit of the host", HOUR, false],
	])("%s, before it resolves", async (_name, whileWaitingMs, written) => {
		const clock = testClock();
		const run = await awakeHost({ dir: await sceneFolder(), clock });
		await run.openItem();
		clock.advance(3 * HOUR);
		const awake = await run.keepAwake({ afterWorkMs: 0, whileWaitingMs });
		expect(existsSync(awake.beatFile)).toBe(written);
	});
});
