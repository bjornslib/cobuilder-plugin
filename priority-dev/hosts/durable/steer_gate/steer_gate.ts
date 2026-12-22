import { evaluate, type Action, type State } from "../../../core/policy_execution/evaluate.ts";
import type { DeciderRule } from "../../../core/policy_execution/policy_file.ts";
import { PRIORITY_POLICY, type Policy } from "../../../core/policy_execution/priority_policy.ts";
import { continueStepSent } from "../../../core/policy_execution/unpressed_steer_decisions/unpressed_steer_rules.ts";
import type { DeciderOutcome } from "../decider_call/decider_call.ts";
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
export type GateDecision = {
	verdict: Verdict;
	ruleId: string;
	actionHash: string;
	readingHash: string;
	/** Set from a winning DECIDE rule, with the verdict ASK. The steer tool asks this decider; the gate never does. */
	decider?: DeciderRule;
	/** Set by `resolveDecider`: the answer of the decider that gave the verdict. */
	decidedBy?: DeciderOutcome;
};

/** The kind of action that a steer is: `continue` when it sends a D1 continue step of the newest Reading as it is, `reply` otherwise. */
export function actionKindOf(call: SteerCall, newest: ChildReading | undefined): "continue" | "reply" {
	return call.followsD1 && continueStepSent(newest?.reading.result?.steps ?? [], call.text) ? "continue" : "reply";
}

/** Decide one steer by `evaluate` of the policy, PRIORITY_POLICY by default. Pure: it reads the call and the state, and changes neither. */
export function steerGate(call: SteerCall, state: OrchestratorState, policy: Policy = PRIORITY_POLICY): GateDecision {
	const newest = state.newestReadings[call.childId];
	const readingHash = newest?.readingHash ?? "";
	const answered = call.readingHash ?? newest?.readingHash;
	const action: Action = {
		kind: actionKindOf(call, newest),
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
	return {
		verdict: decision.verdict,
		ruleId: decision.rule_id,
		actionHash: decision.action_hash,
		readingHash,
		...(decision.decider === undefined ? {} : { decider: decision.decider }),
	};
}

/** Decide one board post of the orchestrator by `evaluate`. It names no team lead and answers no Reading. A DECIDE rule stays ASK: no decider goes with it. */
export function boardPostGate(args: Record<string, unknown>, state: OrchestratorState, policy: Policy = PRIORITY_POLICY): GateDecision {
	const decision = evaluate({ kind: "board-post", payload: args, author: "orchestrator" }, { newest: null, readingHash: "", teamLeads: state.teamLeads }, policy);
	return { verdict: decision.verdict, ruleId: decision.rule_id, actionHash: decision.action_hash, readingHash: "" };
}

/** Decide one steer of the host that wakes a team lead for a board thread. `newest` is the Reading that says whether the lead waits on the engineer. It answers no Reading. */
export function boardSteerGate(payload: Record<string, unknown>, state: OrchestratorState, newest: State["newest"], policy: Policy = PRIORITY_POLICY): GateDecision {
	const decision = evaluate({ kind: "board-steer", payload, author: "host" }, { newest, readingHash: "", teamLeads: state.teamLeads }, policy);
	return { verdict: decision.verdict, ruleId: decision.rule_id, actionHash: decision.action_hash, readingHash: "" };
}
