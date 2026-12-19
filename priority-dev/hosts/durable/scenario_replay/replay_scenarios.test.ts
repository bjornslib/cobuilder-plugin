import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadReplayLine, type ReplayCheck, type ReplayResult } from "../test_support/replay_modules.ts";
import type { Recording } from "./scenario_recording.ts";

// Slice 32, E11: `node replay_scenarios.ts <recording file>...` replays each recording with the real model and prints one line for each. The line
// names the recording, PASS or FAIL, whether the tool calls equal the recorded ones, and the checks that were skipped. With no argument, it prints the
// usage and exits 2.

const CLI = join(import.meta.dirname, "replay_scenarios.ts");
const GOAL = "Build the calculator and run its tests.";
const recording: Recording = { name: "calc-replay", goal: GOAL, stops: [{ childId: "team-lead-7", text: "<team-lead-data childId=\"team-lead-7\">" }], toolCalls: ["start_team_lead"] };
const replayed: ReplayResult = { toolCalls: ["start_team_lead"], messages: ["Stop noted"], attention: 0, stopsDelivered: 1, started: [GOAL] };
const passed: ReplayCheck = { passed: true, checks: [], skipped: [], teamLeads: { recorded: 1, started: 1 } };

describe("replay_scenarios.ts, the command", () => {
	it("prints the usage and exits 2 when no recording is given", () => {
		const run = spawnSync(process.execPath, [CLI], { encoding: "utf8" });
		expect(run.status).toBe(2);
		expect(run.stderr).toContain("usage");
	});
});

describe("replayLine, the line for one recording", () => {
	it("names the recording, PASS, and that the tool calls equal the recorded ones", async () => {
		const replayLine = await loadReplayLine();
		const line = replayLine(recording, replayed, passed);
		expect(line).toContain("calc-replay");
		expect(line).toContain("PASS");
		expect(line).toContain("equal");
		expect(line).not.toContain("not equal");
	});

	it("names FAIL, and that the tool calls differ from the recorded ones, when a check failed", async () => {
		const replayLine = await loadReplayLine();
		const other: ReplayResult = { ...replayed, toolCalls: ["steer_team_lead"] };
		const failed: ReplayCheck = { passed: false, checks: [{ check: { toolCalled: "start_team_lead" }, ok: false, detail: "no tool-call entry named start_team_lead" }], skipped: [], teamLeads: { recorded: 1, started: 1 } };
		const line = replayLine(recording, other, failed);
		expect(line).toContain("FAIL");
		expect(line).toContain("not equal");
	});

	it("lists each skipped check", async () => {
		const replayLine = await loadReplayLine();
		const skipping: ReplayCheck = { ...passed, skipped: [{ check: { fileExists: "calculator.py" }, reason: "skipped: needs a team lead" }] };
		expect(replayLine(recording, replayed, skipping)).toContain("calculator.py");
	});
});
