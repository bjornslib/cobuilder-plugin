import { appendFileSync } from "node:fs";
import { evaluate } from "../../../core/policy_execution/evaluate.ts";
import type { Policy } from "../../../core/policy_execution/priority_policy.ts";

/** One line of `<file>.changes.jsonl`: one change of the answer switch, with the ISO time, the author, and the hash of the new policy. */
export type PolicyChange = { time: string; author: "engineer"; answers: boolean; ruleId: "orchestrator-reply"; policyHash: string };

/** The `policy_hash` that `evaluate` gives for `policy`. It depends on the policy only, so any action and state give it. */
const policyHashOf = (policy: Policy): string => evaluate({ kind: "notify", payload: {}, author: "orchestrator" }, { newest: null, readingHash: "" }, policy).policy_hash;

/** Append one PolicyChange line to the change log of the policy file `file`. */
export function appendPolicyChange(file: string, o: { answers: boolean; author: "engineer"; policy: Policy; now: number }): void {
	const change: PolicyChange = { time: new Date(o.now).toISOString(), author: o.author, answers: o.answers, ruleId: "orchestrator-reply", policyHash: policyHashOf(o.policy) };
	appendFileSync(`${file}.changes.jsonl`, `${JSON.stringify(change)}\n`);
}
