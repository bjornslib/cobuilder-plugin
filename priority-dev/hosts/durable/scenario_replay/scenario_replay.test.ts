import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { quoteTeamLeadData } from "../stop_delivery/team_lead_data_quote.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { recordLiveRun } from "../test_support/replay_live_run.ts";
import { loadReadRecording, loadReplay, loadWriteRecording, type ReplayOptions } from "../test_support/replay_modules.ts";
import { realClock, replayModel } from "../test_support/replay_model.ts";
import { childReading } from "../test_support/stop_delivery_modules.ts";
import { sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import type { Recording } from "./scenario_recording.ts";

// Slice 32, E11: a replay feeds the recorded team-lead stops to a fresh host, with the orchestrator model of the test. The orchestrator starts a team lead
// for the goal, and each stop is admitted once, in order, with no team lead and no machine. The tests run offline and in real time, with a 0.3 s idle limit.

const GOAL = "Build the calculator and run its tests.";
const IDLE_SECONDS = 0.3;
const START_ONE = "start one team lead";
const START_TWO = "start a second team lead";

let dir: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "scenario-replay-"));
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

const stopOf = (childId: string) => ({ childId, text: quoteTeamLeadData(childReading({ childId })) });
const startOf = (task: string) => ({ name: "start_team_lead", args: { task } });
const startsGoal = () => replayModel((goal) => [startOf(goal)]);
const recordingOf = (stops: { childId: string; text: string }[], toolCalls: string[]): Recording => ({ name: "calc-replay", goal: GOAL, stops, toolCalls });

/** The options of one replay: a store of its own in `dir`, the real clock, and the idle limit. */
function optionsWith(extra: Partial<ReplayOptions>): ReplayOptions {
	return { storeFile: join(dir, `${randomUUID()}.sqlite`), idleSeconds: IDLE_SECONDS, now: realClock.now, sleep: realClock.sleep, ...extra };
}

describe("a replay of a scripted orchestrator", () => {
	it("admits the goal and the stop, and gives the tool calls, the messages, and the started tasks", async () => {
		const replay = await loadReplay();
		const result = await replay(recordingOf([stopOf("team-lead-7")], ["start_team_lead"]), optionsWith({ models: startsGoal().models }));
		expect(result.toolCalls).toEqual(["start_team_lead"]);
		expect(result.started).toEqual([GOAL]);
		expect(result.stopsDelivered).toBe(1);
		expect(result.attention).toBe(0);
		expect(result.messages).toContain("Stop noted");
	});

	it("delivers each stop once and in order, and makes no call to a team-lead machine", async () => {
		const replay = await loadReplay();
		const stops = [stopOf("team-lead-7"), stopOf("team-lead-8")];
		const model = replayModel(() => [startOf(START_ONE), startOf(START_TWO)]);
		const machine = fakeProcessPort({ [TEAM_LEAD_FILE]: sessionTextAt() });
		const result = await replay(recordingOf(stops, ["start_team_lead", "start_team_lead"]), optionsWith({ models: model.models, ports: machine.port }));
		const delivered = model.calls.filter((call) => call.lastRole === "user" && call.lastText.startsWith("<team-lead-data")).map((call) => call.lastText);
		expect(delivered).toEqual(stops.map((stop) => stop.text));
		expect(result.stopsDelivered).toBe(2);
		expect(result.started).toEqual([START_ONE, START_TWO]);
		expect(machine.calls).toEqual([]);
	});

	it("gives up waiting when the orchestrator starts no team lead, and still delivers the stop", async () => {
		const replay = await loadReplay();
		const result = await replay(recordingOf([stopOf("team-lead-7")], []), optionsWith({ models: replayModel(() => []).models }));
		expect(result.toolCalls).toEqual([]);
		expect(result.started).toEqual([]);
		expect(result.stopsDelivered).toBe(1);
	});
});

describe("a replay of a recording made from a live run", () => {
	it("gives the same tool calls as the live run", async () => {
		const replay = await loadReplay();
		const live = await recordLiveRun("calc", GOAL, dir);
		expect(live.toolCalls).toEqual(["start_team_lead"]);
		const result = await replay(live, optionsWith({ models: startsGoal().models }));
		expect(result.toolCalls).toEqual(live.toolCalls);
		expect(result.stopsDelivered).toBe(live.stops.length);
	});

	it("gives the same tool calls for a recording made from the first replay, replayed again", async () => {
		const replay = await loadReplay();
		const writeRecording = await loadWriteRecording();
		const readRecording = await loadReadRecording();
		const live = await recordLiveRun("calc", GOAL, dir);
		const first = await replay(live, optionsWith({ models: startsGoal().models }));
		const path = await writeRecording({ ...live, toolCalls: first.toolCalls }, dir);
		const again = await replay(await readRecording(path), optionsWith({ models: startsGoal().models }));
		expect(first.toolCalls).toEqual(live.toolCalls);
		expect(again.toolCalls).toEqual(first.toolCalls);
	});
});
