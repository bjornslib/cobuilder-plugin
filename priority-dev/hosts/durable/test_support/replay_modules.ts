import type { Check, CheckResult } from "../scenario_run/scenario_types.ts";
import type { RunView } from "../scenario_run/scenario_checks.ts";
import type { ProcessPort } from "../../../core/host_ports.ts";
import type { Models } from "@earendil-works/pi-ai/models";
import type { Recording } from "../scenario_replay/scenario_recording.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { exportOf } from "./host_modules.ts";

/**
 * The pinned contract of scenario_replay/ (slice 32, E11, "A replay tests the orchestrator alone"). Each loader gives the function of its module, or
 * fails an assertion while the module does not export it, so a missing module is a failing test and not an import error.
 *
 * scenario_recording.ts: `recordingOf(s, view, redact?)` gives the Recording of one run: the stops of the orchestrator in order, with each childId, and
 *   the tool names of its tool calls in order. `writeRecording(recording, dir)` writes `<dir>/<name>.recording.json` and gives its path.
 *   `readRecording(path)` gives the Recording, or throws an Error that names the bad field.
 * replay_route.ts: `replayRoute(childIds)` gives a TeamLeadRoute with no machine, the list of the started tasks, and the list of the steers.
 * scenario_replay.ts: `replay(recording, o)` starts the oversight host on the recording, admits the goal and each stop, and gives what the orchestrator did.
 * replay_checks.ts: `checkReplay(recording, result, checks)` runs the checks that need no team lead, and skips the others.
 * replay_scenarios.ts: `replayLine(recording, replayed, outcome)` gives the one line that the command prints for a recording.
 */
export type RecordingOf = (s: { name: string; goal: string }, view: RunView, redact?: (text: string) => string) => Recording;
export type WriteRecording = (recording: Recording, dir: string) => Promise<string>;
export type ReadRecording = (path: string) => Promise<Recording>;
export type ReplayRoute = (childIds: string[]) => {
	route: TeamLeadRoute;
	started: string[];
	steers: { childId: string; text: string }[];
};

export type ReplayResult = { toolCalls: string[]; messages: string[]; attention: number; stopsDelivered: number; started: string[] };
export type ReplayOptions = {
	model?: string;
	models?: Models;
	storeFile: string;
	idleSeconds?: number;
	now(): number;
	sleep(ms: number): Promise<void>;
	ports?: ProcessPort;
};
export type Replay = (recording: Recording, o: ReplayOptions) => Promise<ReplayResult>;

export type ReplayCheck = {
	passed: boolean;
	checks: CheckResult[];
	skipped: { check: Check; reason: string }[];
	teamLeads: { recorded: number; started: number };
};
export type CheckReplay = (recording: Recording, result: ReplayResult, checks: Check[]) => Promise<ReplayCheck>;
export type ReplayLine = (recording: Recording, replayed: ReplayResult, outcome: ReplayCheck) => string;

export const loadRecordingOf = () => exportOf<RecordingOf>("../scenario_replay/scenario_recording.ts", "recordingOf");
export const loadWriteRecording = () => exportOf<WriteRecording>("../scenario_replay/scenario_recording.ts", "writeRecording");
export const loadReadRecording = () => exportOf<ReadRecording>("../scenario_replay/scenario_recording.ts", "readRecording");
export const loadReplayRoute = () => exportOf<ReplayRoute>("../scenario_replay/replay_route.ts", "replayRoute");
export const loadReplay = () => exportOf<Replay>("../scenario_replay/scenario_replay.ts", "replay");
export const loadCheckReplay = () => exportOf<CheckReplay>("../scenario_replay/replay_checks.ts", "checkReplay");
export const loadReplayLine = () => exportOf<ReplayLine>("../scenario_replay/replay_scenarios.ts", "replayLine");
