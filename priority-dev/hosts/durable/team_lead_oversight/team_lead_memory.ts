import type { JobCheck } from "../done_check/stop_check.ts";
import type { AccessMode, WorkspaceMode } from "../goal_delivery/launch_spec.ts";
import type { OrchestratorState } from "../steer_gate/steer_gate.ts";
import type { ChildReading } from "../stop_delivery/child_reading.ts";
import type { LeadStats, TranscriptRef } from "../stop_delivery/team_lead_route.ts";
import type { ReadState } from "../waiting_lead/waiting_state.ts";
import type { StartedTeamLead } from "./oversight_host.ts";

/** What the host knows about its team leads: where each session file sits, the newest ChildReading of each, what each was started with, and the goal of the engineer for its job, and the figures of its newest stop. `checks` holds the done check of each job that has one. */
export type Memory = { refs: Map<string, TranscriptRef>; newest: Map<string, ChildReading>; reading: Map<string, ReadState>; started: Map<string, StartedTeamLead>; names: Map<string, string>; goals: Map<string, string>; goalIds: Map<string, string>; figures: Map<string, LeadStats>; checks: Map<string, JobCheck>; workspaces: Map<string, WorkspaceMode>; accesses: Map<string, AccessMode>; state(): OrchestratorState };

export function teamLeadMemory(): Memory {
	const refs = new Map<string, TranscriptRef>();
	const newest = new Map<string, ChildReading>();
	const state = (): OrchestratorState => ({ teamLeads: [...refs.keys()], newestReadings: Object.fromEntries(newest) });
	return { refs, newest, reading: new Map(), started: new Map(), names: new Map(), goals: new Map(), goalIds: new Map(), figures: new Map(), checks: new Map(), workspaces: new Map(), accesses: new Map(), state };
}
