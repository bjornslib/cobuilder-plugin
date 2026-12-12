import type { ChildReading } from "../stop_delivery/child_reading.ts";
import type { SteerCall, Verdict } from "./steer_gate.ts";

/** The longest steer that the gate lets pass, in characters. */
export const MAX_STEER_CHARS = 4000;

/** What a rule looks at: the call, whether the child is a known team lead, and the newest Reading of the child. */
export type RuleInput = { call: SteerCall; known: boolean; newest: ChildReading | undefined };
export type GateRule = { id: string; verdict: Verdict; matches(input: RuleInput): boolean };

/** True when the step list of the Reading holds a `continue` step with this text, among the steps that the call names (all of them when it names none). */
function sendsContinueStep({ call, newest }: RuleInput): boolean {
	const steps = newest?.reading.result?.steps ?? [];
	const named = call.stepIds === undefined ? steps : call.stepIds.map((index) => steps[index]);
	return named.some((step) => step?.kind === "continue" && step.text === call.text);
}

/**
 * The fixed rule list of epic E4. The first matching DENY wins, then the first matching ASK, then the first matching ALLOW; no match gives ASK.
 * Rule 5 checks no `score_holds`: D1 has no passing Pi score, and epic E5 restores the check through evaluate (engineer's choice, 2026-12-11).
 */
export const STEER_GATE_RULES: GateRule[] = [
	{ id: "unknown-team-lead", verdict: "DENY", matches: ({ known }) => !known },
	{
		id: "needs-human-or-abstain",
		verdict: "DENY",
		matches: ({ newest }) => newest?.reading.result?.needs_human === true || (newest?.reading.result?.abstain ?? null) !== null,
	},
	{ id: "stale-reading", verdict: "DENY", matches: ({ call, newest }) => call.readingHash !== undefined && call.readingHash !== newest?.readingHash },
	{ id: "steer-too-long", verdict: "DENY", matches: ({ call }) => call.text.length > MAX_STEER_CHARS },
	{ id: "steer-d1-continue", verdict: "ALLOW", matches: (input) => input.call.followsD1 && sendsContinueStep(input) },
];
