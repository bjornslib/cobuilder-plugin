import { evaluate, type Action, type State } from "../../../core/policy_execution/evaluate.ts";
import { PRIORITY_POLICY, type Policy } from "../../../core/policy_execution/priority_policy.ts";
import { continueStepSent } from "../../../core/policy_execution/unpressed_steer_decisions/unpressed_steer_rules.ts";
import type { ChildReading } from "../stop_delivery/child_reading.ts";

export type Verdict = "ALLOW" | "ASK" | "DENY";

/**
 * A steer that the orchestrator asks for. `stepIds` are indexes into `reading.result.steps` of the D1 steps that the text sends.
 * `readingHash` is the hash of the Reading that the orchestrator read, as the `<team-lead-data>` block shows it.
 */
export type SteerCall = { childId: string; text: string; followsD1: boolean; stepIds?: number[]; readingHash?: string };

/** What the gate knows: the ids of the known team leads, and the newest ChildReading of each. */
export type OrchestratorState = { teamLeads: string[]; newestReadings: Record<string, ChildReading> };

/** `actionHash` names the steer (child, text, Reading), never the verdict. `readingHash` is the hash of the newest Reading, or "" when there is none. */
export type GateDecision = { verdict: Verdict; ruleId: string; actionHash: string; readingHash: string };

/** Decide one steer by `evaluate` of the policy, PRIORITY_POLICY by default. Pure: it reads the call and the state, and changes neither. */
export function steerGate(call: SteerCall, state: OrchestratorState, policy: Policy = PRIORITY_POLICY): GateDecision {
	const newest = state.newestReadings[call.childId];
	const readingHash = newest?.readingHash ?? "";
	const answered = call.readingHash ?? newest?.readingHash;
	const sendsContinueStep = call.followsD1 && continueStepSent(newest?.reading.result?.steps ?? [], call.text);
	const action: Action = {
		kind: sendsContinueStep ? "continue" : "reply",
		payload: {
			childId: call.childId,
			text: call.text,
			...(call.stepIds === undefined ? {} : { stepIds: call.stepIds }),
			...(answered === undefined ? {} : { readingHash: answered }),
		},
		author: "orchestrator",
	};
	const evaluated: State = {
		newest: newest === undefined ? null : { reading: newest.reading, readingHash: newest.readingHash },
		readingHash: answered ?? "",
		teamLeads: state.teamLeads,
	};
	const decision = evaluate(action, evaluated, policy);
	return { verdict: decision.verdict, ruleId: decision.rule_id, actionHash: decision.action_hash, readingHash };
}
