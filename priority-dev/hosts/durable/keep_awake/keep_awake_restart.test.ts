import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { closeAttention } from "../attention_notification/attention_item.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { ENGINEER_ENTRY } from "../engineer_channels/engineer_input.ts";
import { AGENT_STARTED, awakeHosts, type Clock, HOUR, MINUTE, NOT_WAITING, sceneFolder, testClock } from "../test_support/keep_awake_scene.ts";
import { isIdle, waitUntil } from "../test_support/transcript_reader.ts";

// Slice 37 of priority-dev-board: the time of the last work is kept in the store. A host restart is not work, so a host that
// crashes and restarts again and again still lets the machine stop.

const TIMEOUT = 60_000;
const awakeHost = awakeHosts({ open: fakeOpenProcess, opened, reset: resetOpened });

type Run = Awaited<ReturnType<typeof awakeHost>>;
type Awake = Awaited<ReturnType<Run["keepAwake"]>>;

/** Each kind of work, with a check of the keeper that sees it. The clock stands at the time of that work afterwards. */
const WORK: [string, (run: Run, awake: Awake, clock: Clock) => Promise<unknown>][] = [
	[
		"a turn of a team lead that stopped",
		async (run, awake) => {
			await run.startLead();
			await run.runTurn();
			await awake.tick();
		},
	],
	[
		"a turn that was in progress when the host ended",
		async (run, awake) => {
			await run.startLead();
			// Its last stop is read, so the next host has no missed stop: that would be new work.
			await run.runTurn();
			run.processOf().emitStdout(AGENT_STARTED);
			await awake.tick();
		},
	],
	[
		"a run of the orchestrator",
		async (run, awake) => {
			run.model.hold();
			await admitHostInput(run.host.harness, run.host.orchestratorId, "A note for you", "note-1");
			await waitUntil(() => isIdle(run.host.harness, run.host.orchestratorId), (idle) => !idle);
			await awake.tick();
			run.model.release();
			await run.idle();
		},
	],
	[
		"a message of the engineer",
		async (run, awake) => {
			await admitHostInput(run.host.harness, run.host.orchestratorId, "Web answer: stay with it", "answer-1", ENGINEER_ENTRY);
			await run.idle();
			await awake.tick();
		},
	],
	[
		"the end of a wait",
		async (run, awake, clock) => {
			await run.openItem();
			clock.advance(3 * HOUR);
			await awake.tick();
			await closeAttention(run.host.harness, "action-1");
			await awake.tick();
		},
	],
];

/** A store whose only work is `work`, and whose host has ended. */
async function workedStore(work: (typeof WORK)[number][1]) {
	const clock = testClock();
	const dir = await sceneFolder();
	const first = await awakeHost({ dir, clock, output: NOT_WAITING });
	await work(first, await first.keepAwake(), clock);
	await first.close();
	/** A new host on the store. It says whether the check of its start wrote the beat file. */
	const restart = async () => {
		const run = await awakeHost({ dir, clock, output: NOT_WAITING });
		const awake = await run.keepAwake();
		const written = existsSync(awake.beatFile);
		await run.close();
		return written;
	};
	return { clock, restart };
}

describe("keepAwake: a host restart", { timeout: TIMEOUT }, () => {
	it("writes nothing when the store holds no work", async () => {
		const { restart } = await workedStore(async () => {});
		expect(await restart()).toBe(false);
	});

	describe.each(WORK)("after %s", (_name, work) => {
		it("writes the beat file within 2 hours of it", async () => {
			const { clock, restart } = await workedStore(work);
			clock.advance(2 * HOUR - MINUTE);
			expect(await restart()).toBe(true);
		});

		it("writes nothing 2 hours after it", async () => {
			const { clock, restart } = await workedStore(work);
			clock.advance(2 * HOUR + MINUTE);
			expect(await restart()).toBe(false);
		});
	});

	it("does not move the time of the last work, however often the host restarts", async () => {
		const { clock, restart } = await workedStore(WORK[0]![1]);
		const written: boolean[] = [];
		for (let n = 0; n < 3; n++) {
			clock.advance(50 * MINUTE);
			written.push(await restart());
		}
		expect(written).toEqual([true, true, false]);
	});
});
