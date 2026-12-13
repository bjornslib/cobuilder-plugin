// The gate of the spikes, for this probe only. The approved design says that the spikes run the spike rule list, whose rule 5 allows a steer that
// sends a D1 continue step unchanged, with no `score_holds` check, "so that the spikes test a steer with no press" (engineer, 2026-12-11;
// epic-E4-design.md, risk 1). Slice 11 (epic E5) built `evaluate` first, and its guards need `score_holds`, which D1 has not got for Pi.
// So this probe gives the oversight host the order of the gate before slice 11 (commit 8e4c1429, `steer_gate.ts`): the first DENY, then the first ASK,
// then the first ALLOW, and no match gives ASK. The rules are `UNPRESSED_STEER_RULES` of core, the five rules of the spike rule list. The host default is `steerGate`.
//
// A D1 `continue` step has no text (`Continue` in `src/priority/interpreter/steps.py` holds only `kind`). So the spike reads "sends the step unchanged"
// as "sends the bare word continue", in the sense of `is_bare_continue` of `src/priority/brief/find_stop.py`: any case, trailing punctuation ignored.
import { createHash } from "node:crypto";
import type { Action, State } from "../../core/policy_execution/evaluate.ts";
import { continueStepSent, UNPRESSED_STEER_RULES } from "../../core/policy_execution/unpressed_steer_decisions/unpressed_steer_rules.ts";
import type { ChildReading } from "../../hosts/durable/stop_delivery/child_reading.ts";
import type { GateDecision, SteerCall, OrchestratorState } from "../../hosts/durable/steer_gate/steer_gate.ts";

const VERDICT_ORDER = ["DENY", "ASK", "ALLOW"] as const;

/** True when the text is the bare word `continue`, in any case, with trailing punctuation or space ignored. */
const isBareContinue = (text: string) => text.trim().replace(/[.!?:;,\s]+$/, "").toLowerCase() === "continue";

/** The Reading with the text of each textless `continue` step set to the steer text, when that text is a bare `continue`. */
function withContinueText(reading: ChildReading["reading"], text: string): ChildReading["reading"] {
	const steps = reading.result?.steps;
	if (steps === undefined || !isBareContinue(text)) return reading;
	const filled = steps.map((step) => (step.kind === "continue" && step.text === undefined ? { ...step, text } : step));
	return { ...reading, result: { ...reading.result, steps: filled } } as ChildReading["reading"];
}

/** Decide one steer by the spike rule list. Pure. A D1 `continue` step that the call sends unchanged is a `continue` action, and any other text is a `reply`. */
export function spikeSteerGate(call: SteerCall, state: OrchestratorState): GateDecision {
	const newest = state.newestReadings[call.childId];
	const readingHash = newest?.readingHash ?? "";
	const reading = newest === undefined ? undefined : withContinueText(newest.reading, call.text);
	const sendsContinueStep = call.followsD1 && continueStepSent(reading?.result?.steps ?? [], call.text, call.stepIds);
	const action: Action = {
		kind: sendsContinueStep ? "continue" : "reply",
		payload: { childId: call.childId, text: call.text, ...(call.stepIds === undefined ? {} : { stepIds: call.stepIds }), ...(call.readingHash === undefined ? {} : { readingHash: call.readingHash }) },
		author: "orchestrator",
	};
	const seen: State = {
		newest: newest === undefined || reading === undefined ? null : { reading, readingHash: newest.readingHash },
		readingHash: call.readingHash ?? readingHash,
		teamLeads: state.teamLeads,
	};
	const actionHash = createHash("sha256").update(JSON.stringify([call.childId, call.text, readingHash])).digest("hex");
	for (const verdict of VERDICT_ORDER) {
		const rule = UNPRESSED_STEER_RULES.find((candidate) => candidate.verdict === verdict && candidate.kinds.includes(action.kind) && (candidate.when?.(action, seen) ?? true));
		if (rule !== undefined) return { verdict, ruleId: rule.id, actionHash, readingHash };
	}
	return { verdict: "ASK", ruleId: "no-match", actionHash, readingHash };
}
