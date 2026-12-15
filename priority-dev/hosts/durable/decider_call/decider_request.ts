import { actionKindOf, type GateDecision, type SteerCall } from "../steer_gate/steer_gate.ts";
import type { ChildReading } from "../stop_delivery/child_reading.ts";

/** The body of the POST to a decider (contracts.md, "The decider contract"). */
export type DeciderRequest = {
	version: 1;
	rule_id: string;
	action: { kind: string; child_id: string; text: string };
	reading: { stop_kind?: string; status: string | null; priority: string | null; needs_human: boolean; abstain: boolean; score_holds: boolean; summary: string };
	last_response: string;
};

const SUMMARY_CHARS = 500;
const LAST_RESPONSE_CHARS = 2000;

/** The request for one steer: the rule, the action, the newest Reading with its summary cut to 500 characters, and the last 2000 characters of the last response. */
export function requestOf(decision: Pick<GateDecision, "ruleId">, call: SteerCall, newest: ChildReading | undefined): DeciderRequest {
	const reading = newest?.reading;
	return {
		version: 1,
		rule_id: decision.ruleId,
		action: { kind: actionKindOf(call, newest), child_id: call.childId, text: call.text },
		reading: {
			...(reading?.stop_kind === undefined ? {} : { stop_kind: reading.stop_kind }),
			status: reading?.result?.status ?? null,
			priority: reading?.result?.priority ?? null,
			needs_human: reading?.result?.needs_human === true,
			abstain: reading?.result?.abstain != null,
			score_holds: reading?.score_holds === true,
			summary: (reading?.agentSummary ?? "").slice(0, SUMMARY_CHARS),
		},
		last_response: (newest?.lastResponse ?? "").slice(-LAST_RESPONSE_CHARS),
	};
}
