import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { exportOf } from "../test_support/board_seat_modules.ts";
import { NOT_RUN, UNKNOWN } from "../test_support/seat_call_modules.ts";

/** The facts of the kill run that the spike record states. */
type HostKillRunOutput = {
	kills: {
		point: string;
		calls: { requestId: string; stateAfterRestart: string; postsAfterSecondRestart: number; outcomes: string[] }[];
	}[];
	/** Whether Durable 1.8 runs an open seat turn of a killed host once the conversation loads again. */
	durableResumesOpenTurn: boolean;
	/** How the host stops that turn. */
	openTurnHandling: string;
};
type RunHostKill = (o: { dir: string }) => Promise<HostKillRunOutput>;

const dirs: string[] = [];
afterEach(async () => {
	for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

const call = (requestId: string, posts: number, outcome: string) => ({
	requestId,
	stateAfterRestart: "unknown",
	postsAfterSecondRestart: posts,
	outcomes: [outcome],
});

describe("host_kill_run", () => {
	it("gives the record each kill point and what Durable does with an open turn", async () => {
		const run = await exportOf<RunHostKill>("../board_runs/host_kill_run.ts", "runHostKill");
		const dir = await mkdtemp(join(tmpdir(), "board-kill-run-"));
		dirs.push(dir);
		const output = await run({ dir });
		expect(output.kills).toEqual([
			{ point: "queued", calls: [call("first", 0, UNKNOWN), call("second", 0, NOT_RUN)] },
			{ point: "before-commit", calls: [call("first", 0, UNKNOWN)] },
			{ point: "after-commit", calls: [call("first", 1, UNKNOWN)] },
		]);
		// Observed on Durable 1.8.0: a turn killed during its model request runs again when the conversation loads.
		expect(output.durableResumesOpenTurn).toBe(true);
		expect(output.openTurnHandling.length).toBeGreaterThan(0);
	}, 120_000);
});
