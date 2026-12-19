import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { entryAt, runView } from "../test_support/scenario_modules.ts";
import { loadReadRecording, loadRecordingOf, loadWriteRecording } from "../test_support/replay_modules.ts";
import { childReading } from "../test_support/stop_delivery_modules.ts";
import { quoteTeamLeadData } from "../stop_delivery/team_lead_data_quote.ts";
import type { ConversationEntry } from "../conversation_view/conversation_entries.ts";
import type { Recording } from "./scenario_recording.ts";

// Slice 32, E11: a scenario run records the team-lead stops that the orchestrator got, in order, and the tool calls that it made. The recording holds
// no vault value: a redact function runs over each text. It is written as `<name>.recording.json` and read back with its shape checked.

const SECRET = "sk-live-VALUE-1234567890";
const GOAL = "Write calculator.py and report.";
const SCENARIO = { name: "calculator-replay", goal: GOAL };

const stopText = (childId: string, lastResponse?: string) => quoteTeamLeadData(childReading(lastResponse === undefined ? { childId } : { childId, lastResponse }));
const orchestratorView = (entries: ConversationEntry[]) => runView({ conversations: [{ id: "orch-1", kind: "orchestrator", entries }] });

let dir: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "scenario-recording-"));
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

describe("recordingOf, the stops and the tool calls of the orchestrator", () => {
	it("gives each team-lead stop of the orchestrator in order, with its childId", async () => {
		const recordingOf = await loadRecordingOf();
		const view = orchestratorView([
			entryAt(1, "input", GOAL, { role: "user" }),
			entryAt(2, "input", stopText("team-lead-7"), { role: "user" }),
			entryAt(3, "tool-call", "{}", { role: "assistant", tool: "steer_team_lead" }),
			entryAt(4, "input", stopText("team-lead-8"), { role: "user" }),
		]);
		expect(recordingOf(SCENARIO, view).stops).toEqual([
			{ childId: "team-lead-7", text: stopText("team-lead-7") },
			{ childId: "team-lead-8", text: stopText("team-lead-8") },
		]);
	});

	it("reads the stops of the orchestrator conversation only", async () => {
		const recordingOf = await loadRecordingOf();
		const view = runView({
			conversations: [
				{ id: "orch-1", kind: "orchestrator", entries: [entryAt(1, "input", GOAL, { role: "user" })] },
				{ id: "team-lead-7", kind: "team-lead", entries: [entryAt(1, "input", stopText("team-lead-7"), { role: "user" })] },
			],
		});
		expect(recordingOf(SCENARIO, view).stops).toEqual([]);
	});

	it("gives the tool names of the orchestrator's tool calls in order, and no tool result", async () => {
		const recordingOf = await loadRecordingOf();
		const view = orchestratorView([
			entryAt(1, "input", GOAL, { role: "user" }),
			entryAt(2, "tool-call", "{}", { role: "assistant", tool: "start_team_lead" }),
			entryAt(3, "tool-result", "started: team-lead-7", { role: "toolResult", tool: "start_team_lead" }),
			entryAt(4, "assistant", "Calculator is ready.", { role: "assistant" }),
			entryAt(5, "tool-call", "{}", { role: "assistant", tool: "steer_team_lead" }),
		]);
		expect(recordingOf(SCENARIO, view).toolCalls).toEqual(["start_team_lead", "steer_team_lead"]);
	});

	it("gives no stops and no tool calls when the orchestrator got none", async () => {
		const recordingOf = await loadRecordingOf();
		expect(recordingOf(SCENARIO, orchestratorView([entryAt(1, "input", GOAL, { role: "user" })]))).toEqual({
			name: "calculator-replay",
			goal: GOAL,
			stops: [],
			toolCalls: [],
		});
		expect(recordingOf(SCENARIO, runView())).toEqual({ name: "calculator-replay", goal: GOAL, stops: [], toolCalls: [] });
	});

	it("gives the childId that the stop block escapes as it was", async () => {
		const recordingOf = await loadRecordingOf();
		const view = orchestratorView([entryAt(1, "input", stopText("team&7"), { role: "user" })]);
		expect(recordingOf(SCENARIO, view).stops.map((stop) => stop.childId)).toEqual(["team&7"]);
	});

	it("applies the redact function to the goal and to each stop text", async () => {
		const recordingOf = await loadRecordingOf();
		const redact = (text: string) => text.replaceAll(SECRET, "[redacted]");
		const view = orchestratorView([entryAt(1, "input", stopText("team-lead-7", `the key is ${SECRET}`), { role: "user" })]);
		const recording = recordingOf({ name: "calculator-replay", goal: `${GOAL} Key: ${SECRET}` }, view, redact);
		expect(recording.goal).not.toContain(SECRET);
		expect(recording.goal).toContain("[redacted]");
		expect(recording.stops[0]?.text).not.toContain(SECRET);
		expect(recording.stops[0]?.text).toContain("[redacted]");
	});
});

describe("writeRecording and readRecording", () => {
	const recording: Recording = {
		name: "calculator-replay",
		goal: GOAL,
		stops: [{ childId: "team-lead-7", text: stopText("team-lead-7") }],
		toolCalls: ["start_team_lead"],
	};

	it("writes <name>.recording.json in the folder and gives its path", async () => {
		const writeRecording = await loadWriteRecording();
		const path = await writeRecording(recording, dir);
		expect(path).toBe(join(dir, "calculator-replay.recording.json"));
		expect(JSON.parse(await readFile(path, "utf8"))).toEqual(recording);
	});

	it("reads back the recording that it wrote", async () => {
		const writeRecording = await loadWriteRecording();
		const readRecording = await loadReadRecording();
		expect(await readRecording(await writeRecording(recording, dir))).toEqual(recording);
	});

	it.each([
		["a stop text that is not a text", { ...recording, stops: [{ childId: "team-lead-7", text: 3 }] }, /stops\[0\]\.text/],
		["a tool call list that is a text", { ...recording, toolCalls: "start_team_lead" }, /toolCalls/],
		["a goal that is a number", { ...recording, goal: 7 }, /goal/],
		["no name", { goal: GOAL, stops: [], toolCalls: [] }, /name/],
	])("rejects %s and names the field", async (_label, value, pattern) => {
		const readRecording = await loadReadRecording();
		const path = join(dir, "bad.recording.json");
		await writeFile(path, JSON.stringify(value));
		await expect(readRecording(path)).rejects.toThrow(pattern);
	});
});
