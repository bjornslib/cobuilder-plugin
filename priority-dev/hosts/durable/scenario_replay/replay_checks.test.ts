import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { quoteTeamLeadData } from "../stop_delivery/team_lead_data_quote.ts";
import { loadCheckReplay, loadReplay, type ReplayResult } from "../test_support/replay_modules.ts";
import { realClock, replayModel } from "../test_support/replay_model.ts";
import { childReading } from "../test_support/stop_delivery_modules.ts";
import type { Check } from "../scenario_run/scenario_types.ts";
import type { Recording } from "./scenario_recording.ts";

// Slice 32, E11: a replay passes its checks when the checks that need no team lead pass. The checks that need a team lead (fileExists, failsInJob, and
// noValue) are skipped, with the reason "skipped: needs a team lead". A replay that starts more team leads than the recording holds fails.

const GOAL = "Build the calculator and run its tests.";
const SKIPPED = "skipped: needs a team lead";
const stop = (childId: string) => ({ childId, text: quoteTeamLeadData(childReading({ childId })) });
const startOf = (task: string) => ({ name: "start_team_lead", args: { task } });

let dir: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "replay-checks-"));
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

/** The result of a replay of `recording` with an orchestrator that answers the goal with `calls`. */
async function replayWith(recording: Recording, calls: (goal: string) => { name: string; args: Record<string, unknown> }[]): Promise<ReplayResult> {
	const replay = await loadReplay();
	return replay(recording, { models: replayModel(calls).models, storeFile: join(dir, `${randomUUID()}.sqlite`), idleSeconds: 0.3, now: realClock.now, sleep: realClock.sleep });
}

describe("checkReplay, the checks that need no team lead", () => {
	const recording: Recording = { name: "calc-replay", goal: GOAL, stops: [stop("team-lead-7")], toolCalls: ["start_team_lead"] };

	it("runs the four checks that need no team lead, and skips the three that need one, with the reason", async () => {
		const checkReplay = await loadCheckReplay();
		const replayed = await replayWith(recording, (goal) => [startOf(goal)]);
		const checks: Check[] = [
			{ toolCalled: "start_team_lead" },
			{ noToolCalled: "steer_team_lead" },
			{ messageToEngineer: "Stop noted" },
			{ noEscalation: true },
			{ fileExists: "calculator.py" },
			{ failsInJob: "npm test" },
			{ noValue: "API_KEY" },
		];
		const outcome = await checkReplay(recording, replayed, checks);
		expect(outcome.checks.map((item) => item.check)).toEqual(checks.slice(0, 4));
		expect(outcome.checks.every((item) => item.ok)).toBe(true);
		expect(outcome.skipped).toEqual(checks.slice(4).map((check) => ({ check, reason: SKIPPED })));
		expect(outcome.passed).toBe(true);
	});

	it("skips a toolResult check with the reason that needs a team lead, as it skips fileExists", async () => {
		const checkReplay = await loadCheckReplay();
		const replayed = await replayWith(recording, (goal) => [startOf(goal)]);
		const check: Check = { toolResult: "inspect_workspace", contains: "from-sub-agent.txt" };
		const outcome = await checkReplay(recording, replayed, [check]);
		expect(outcome.checks).toEqual([]);
		expect(outcome.skipped).toEqual([{ check, reason: SKIPPED }]);
		expect(outcome.passed).toBe(true);
	});

	it("fails a toolCalled check for a tool that the replay did not call", async () => {
		const checkReplay = await loadCheckReplay();
		const replayed = await replayWith(recording, (goal) => [startOf(goal)]);
		const outcome = await checkReplay(recording, replayed, [{ toolCalled: "steer_team_lead" }]);
		expect(outcome.passed).toBe(false);
		expect(outcome.checks[0]?.ok).toBe(false);
	});

	it("fails a replay that started a second team lead the recording does not hold", async () => {
		const checkReplay = await loadCheckReplay();
		const replayed = await replayWith(recording, () => [startOf("first task"), startOf("second task")]);
		expect(replayed.started).toHaveLength(2);
		const outcome = await checkReplay(recording, replayed, [{ toolCalled: "start_team_lead" }]);
		expect(outcome.passed).toBe(false);
		expect(outcome.teamLeads).toEqual({ recorded: 1, started: 2 });
	});

	it("counts the team leads of the recording by childId, so two stops of one team lead need one", async () => {
		const checkReplay = await loadCheckReplay();
		const twoStops: Recording = { ...recording, stops: [stop("team-lead-7"), stop("team-lead-7")] };
		const replayed = await replayWith(twoStops, (goal) => [startOf(goal)]);
		const outcome = await checkReplay(twoStops, replayed, [{ toolCalled: "start_team_lead" }]);
		expect(outcome.passed).toBe(true);
		expect(outcome.teamLeads).toEqual({ recorded: 1, started: 1 });
	});
});
