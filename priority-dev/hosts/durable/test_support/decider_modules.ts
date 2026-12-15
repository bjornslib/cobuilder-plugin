import { exportOf } from "./host_modules.ts";
import { corePolicyData } from "./policy_source_modules.ts";
import type { GateDecision, OrchestratorState, SteerCall, SteerGate } from "./steer_gate_modules.ts";
import { loadSteerGate } from "./steer_gate_modules.ts";

/**
 * The pinned contract of hosts/durable/decider_call (policy-deciders slice 4, 03-program-design.md "Types & signatures").
 *
 * `askDecider(rule, request, deps)` makes one POST to `rule.url` with the JSON `request`, `Content-Type: application/json`, a timeout of `rule.timeout_ms`,
 * and `Authorization: Bearer <deps.env[rule.auth_env]>` when the rule has `auth_env`. It never throws, and it never gives ALLOW for a failure.
 * `answerOf(body, rule)` reads the parsed body of the answer. `resolveDecider(decision, call, newest, deps)` asks the decider of the decision and gives the
 * decision back with the verdict that the answer gives and `decidedBy` set. A decision with no `decider` comes back as it is, with no call.
 */
export type DeciderRule = { url: string; timeout_ms: number; auth_env?: string; allow_at: number; deny_at?: number };
export type DeciderAnswer = "ALLOW" | "ASK" | "DENY";
export type DeciderOutcome = { url: string; answer: DeciderAnswer; detail: string; latencyMs: number };
export type DeciderRequest = {
	version: 1;
	rule_id: string;
	action: { kind: string; child_id: string; text: string };
	reading: { stop_kind?: string; status: string | null; priority: string | null; needs_human: boolean; abstain: boolean; score_holds: boolean; summary: string };
	last_response: string;
};
export type DeciderDeps = { fetch: typeof fetch; env: Record<string, string | undefined>; now(): number };
export type DecidedGateDecision = GateDecision & { decider?: DeciderRule; decidedBy?: DeciderOutcome };

type NewestReading = OrchestratorState["newestReadings"][string];

export const loadAskDecider = () => exportOf<(rule: DeciderRule, request: DeciderRequest, deps: DeciderDeps) => Promise<DeciderOutcome>>("../decider_call/decider_call.ts", "askDecider");
export const loadAnswerOf = () => exportOf<(body: unknown, rule: DeciderRule) => { answer: DeciderAnswer; detail: string }>("../decider_call/decider_answer.ts", "answerOf");
export const loadResolveDecider = () =>
	exportOf<(decision: DecidedGateDecision, call: SteerCall, newest: NewestReading | undefined, deps: DeciderDeps) => Promise<DecidedGateDecision>>("../decider_call/steer_decider.ts", "resolveDecider");

/** The id of the DECIDE rule that the scenes use in place of orchestrator-reply. */
export const DECIDE_RULE_ID = "orchestrator-reply-decide";

/** A decider rule for `url`, with the default timeout of the contract and the thresholds of its example. */
export const deciderRule = (url: string, overrides: Partial<DeciderRule> = {}): DeciderRule => ({ url, timeout_ms: 800, allow_at: 0.9, deny_at: 0.2, ...overrides });

/** A request for the `askDecider` tests: its content is what the body of the POST must hold. */
export const sampleRequest = (): DeciderRequest => ({
	version: 1,
	rule_id: DECIDE_RULE_ID,
	action: { kind: "reply", child_id: "team-lead-7", text: "Use the session store for the marks." },
	reading: { stop_kind: "turn_end", status: "done", priority: "P2", needs_human: false, abstain: false, score_holds: true, summary: "The reader is done." },
	last_response: "The reader is done.",
});

/** The core policy file with the rule orchestrator-reply replaced by a DECIDE rule of scope steer that holds `decider`. */
export function policyWithDecider(decider: DeciderRule | Record<string, unknown>) {
	const file = corePolicyData();
	const rules = file.rules.map((rule) => (rule.id === "orchestrator-reply" ? { id: DECIDE_RULE_ID, kinds: ["reply"], verdict: "DECIDE", scope: "steer", decider } : rule));
	return { ...file, rules };
}

/** The steer gate under `policyWithDecider(decider)`, built from the text of the policy file with the code of the core. */
export async function loadDeciderGate(decider: DeciderRule): Promise<SteerGate> {
	const steerGate = (await loadSteerGate()) as (call: SteerCall, state: OrchestratorState, policy: unknown) => GateDecision;
	const parsePolicyFile = await exportOf<(text: string) => unknown>("../../../core/policy_execution/policy_file.ts", "parsePolicyFile");
	const policyFromFile = await exportOf<(file: unknown) => unknown>("../../../core/policy_execution/priority_policy.ts", "policyFromFile");
	const policy = policyFromFile(parsePolicyFile(JSON.stringify(policyWithDecider(decider))));
	return (call, state) => steerGate(call, state, policy);
}
