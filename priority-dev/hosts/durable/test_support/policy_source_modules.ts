import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { exportOf } from "./host_modules.ts";

/**
 * The pinned contract of policy_source/policy_source.ts (policy-deciders slice 1, 03-program-design.md "Types & signatures").
 *
 * `openPolicySource` reads the policy file that the host decides by. When `file` is missing, it copies `defaultFile` to `file` once,
 * and it never writes `defaultFile`. `current()` stats the file at each call and reads it again when the mtime or the size changed.
 * A file that does not parse or validate gives the policy with no file rules (`policyFromFile({ version: 1, rules: [] })`), and the
 * answer switch `error`. `log` gets the reason once for each change of the file.
 */
export type AnswerSwitch = "on" | "off" | "custom" | "error";

/** The policy as `core/policy_execution/priority_policy.ts` gives it. A test reads only the ids and the verdicts of the rules. */
export type Policy = { version: 1; rules: { id: string; kinds: string[]; verdict: string; scope?: "steer" }[] };

export type PolicySource = {
	current(): Policy;
	answerSwitch(): { state: AnswerSwitch; error?: string };
};

export type OpenPolicySource = (o: { file: string; defaultFile: string; now(): number; log?(message: string): void }) => PolicySource;

export const loadOpenPolicySource = () => exportOf<OpenPolicySource>("../policy_source/policy_source.ts", "openPolicySource");

/** The core policy file. The host copies it once, and no test or host ever writes it. */
export const CORE_POLICY_FILE = fileURLToPath(new URL("../../../core/policy_execution/priority-policy.json", import.meta.url));

type FileRule = { id: string; kinds: string[]; verdict: string; scope?: string };
type PolicyFileData = { version: number; rules: FileRule[] };

export const corePolicyData = (): PolicyFileData => JSON.parse(readFileSync(CORE_POLICY_FILE, "utf8")) as PolicyFileData;

/** The core policy with the rule orchestrator-reply set to `verdict`, or taken out (`"absent"`). */
export function policyWithReply(verdict: string | "absent"): PolicyFileData {
	const file = corePolicyData();
	const rules = file.rules.flatMap((rule) => (rule.id !== "orchestrator-reply" ? [rule] : verdict === "absent" ? [] : [{ ...rule, verdict }]));
	return { ...file, rules };
}

/** A hand edit of the engineer: the file is written in place, as an editor writes it. */
export function editByHand(file: string, data: PolicyFileData | string): void {
	writeFileSync(file, typeof data === "string" ? data : `${JSON.stringify(data, null, 2)}\n`);
}

/** A policy file that does not parse. */
export const BROKEN_JSON = '{ "version": 1, "rules": [ { "id": "orchestrator-reply", ';
