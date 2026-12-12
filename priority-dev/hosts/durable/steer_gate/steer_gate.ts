import { createHash } from "node:crypto";
import type { ChildReading } from "../stop_delivery/child_reading.ts";
import { STEER_GATE_RULES, type RuleInput } from "./steer_gate_rule_list.ts";

export type Verdict = "ALLOW" | "ASK" | "DENY";

/**
 * A steer that the orchestrator asks for. `stepIds` are indexes into `reading.result.steps` of the D1 steps that the text sends.
 * `readingHash` is the hash of the Reading that the orchestrator read, as the `<team-lead-data>` block shows it.
 */
export type SteerCall = { childId: string; text: string; followsD1: boolean; stepIds?: number[]; readingHash?: string };

/** What the gate knows: the ids of the known team leads, and the newest ChildReading of each. */
export type OrchestratorState = { teamLeads: string[]; newestReadings: Record<string, ChildReading> };

/** `actionHash` names the steer (child, text, newest Reading), never the verdict. `readingHash` is the hash of the newest Reading, or "" when there is none. */
export type GateDecision = { verdict: Verdict; ruleId: string; actionHash: string; readingHash: string };

const NO_MATCH = "no-match";
const VERDICT_ORDER: Verdict[] = ["DENY", "ASK", "ALLOW"];

/** Decide one steer. Pure: it reads the call and the state, and changes neither. */
export function steerGate(call: SteerCall, state: OrchestratorState): GateDecision {
	const newest = state.newestReadings[call.childId];
	const readingHash = newest?.readingHash ?? "";
	const actionHash = createHash("sha256").update(JSON.stringify([call.childId, call.text, readingHash])).digest("hex");
	const input: RuleInput = { call, known: state.teamLeads.includes(call.childId), newest };
	for (const verdict of VERDICT_ORDER) {
		const rule = STEER_GATE_RULES.find((candidate) => candidate.verdict === verdict && candidate.matches(input));
		if (rule !== undefined) return { verdict, ruleId: rule.id, actionHash, readingHash };
	}
	return { verdict: "ASK", ruleId: NO_MATCH, actionHash, readingHash };
}
