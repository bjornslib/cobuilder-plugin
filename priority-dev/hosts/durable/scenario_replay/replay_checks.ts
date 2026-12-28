// The checks of a replay. A replay has no team lead and no machine, so only the checks over the orchestrator run: toolCalled, noToolCalled,
// messageToEngineer, and noEscalation. fileExists, failsInJob, noValue, toolResult, and blockerAnswered need a team lead, and they are reported as skipped. A replay also fails
// when the orchestrator started more team leads than the recording holds.

import type { ConversationEntry } from "../conversation_view/conversation_entries.ts";
import { runChecks, type RunView } from "../scenario_run/scenario_checks.ts";
import type { RunPorts } from "../scenario_run/scenario_ports.ts";
import type { Check, CheckResult } from "../scenario_run/scenario_types.ts";
import type { Recording } from "./scenario_recording.ts";
import type { ReplayResult } from "./scenario_replay.ts";

export const SKIPPED_NEEDS_TEAM_LEAD = "skipped: needs a team lead";
export const SKIPPED_NEEDS_CHAT = "skipped: needs the telegram chat";

export type ReplayCheck = {
	passed: boolean;
	checks: CheckResult[];
	skipped: { check: Check; reason: string }[];
	teamLeads: { recorded: number; started: number };
};

/** The view of the replay: its tool calls and its messages as entries, and its open attention items. The order of the entries is not kept. */
function viewOf(result: ReplayResult): RunView {
	const entries: ConversationEntry[] = [
		...result.toolCalls.map((tool) => ({ kind: "tool-call", tool, text: "" })),
		...result.messages.map((text) => ({ kind: "assistant", text })),
	].map((entry, at) => ({ n: at + 1, time: 0, ...entry }));
	return { conversations: [{ id: "replay", kind: "orchestrator", entries }], state: { attention: Array.from({ length: result.attention }, () => ({})) }, jobDirs: [] };
}

/** The checks run over the view of the replay, which holds no port to a machine: a check that reaches one never runs here. */
const refuse = (): never => {
	throw new Error(SKIPPED_NEEDS_TEAM_LEAD);
};
const noMachinePorts: RunPorts = {
	startHost: refuse,
	blockerRaisers: refuse,
	jobDirs: refuse,
	readJobFile: refuse,
	runInJob: refuse,
	vaultValue: refuse,
	costUsd: refuse,
	now: refuse,
	sleep: refuse,
	removeRun: refuse,
};

/** The checks that the replay can run, and the ones it skips, with the reason. A replay passes when every run check passes and it started no new team lead. */
export async function checkReplay(recording: Recording, result: ReplayResult, checks: Check[]): Promise<ReplayCheck> {
	const runnable: Check[] = [];
	const skipped: ReplayCheck["skipped"] = [];
	for (const check of checks) {
		if ("fileExists" in check || "failsInJob" in check || "noValue" in check || "toolResult" in check || "blockerAnswered" in check) skipped.push({ check, reason: SKIPPED_NEEDS_TEAM_LEAD });
		else if ("telegramSent" in check) skipped.push({ check, reason: SKIPPED_NEEDS_CHAT });
		else runnable.push(check);
	}
	const results = await runChecks(runnable, viewOf(result), noMachinePorts);
	const teamLeads = { recorded: new Set(recording.stops.map((stop) => stop.childId)).size, started: result.started.length };
	return { passed: results.every((item) => item.ok) && teamLeads.started <= teamLeads.recorded, checks: results, skipped, teamLeads };
}
