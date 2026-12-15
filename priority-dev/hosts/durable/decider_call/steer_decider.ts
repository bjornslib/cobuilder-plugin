import type { GateDecision, SteerCall } from "../steer_gate/steer_gate.ts";
import type { ChildReading } from "../stop_delivery/child_reading.ts";
import { askDecider, type DeciderDeps } from "./decider_call.ts";
import { requestOf } from "./decider_request.ts";

/**
 * Resolve the ASK of a steer under a DECIDE rule: ask the decider of the decision, and give the decision back with the verdict of its answer and `decidedBy` set.
 * A decision with no `decider` comes back as it is, with no call. `askDecider` never throws and never gives ALLOW for a failure, so a failure gives ASK.
 */
export async function resolveDecider(decision: GateDecision, call: SteerCall, newest: ChildReading | undefined, deps: DeciderDeps): Promise<GateDecision> {
	if (decision.decider === undefined) return decision;
	const outcome = await askDecider(decision.decider, requestOf(decision, call, newest), deps);
	return { ...decision, verdict: outcome.answer, decidedBy: outcome };
}
