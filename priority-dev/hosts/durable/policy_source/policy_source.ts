import { constants, copyFileSync, existsSync, readFileSync, statSync } from "node:fs";
import { type Policy, type PolicyFile, policyFromFile } from "../../../core/policy_execution/priority_policy.ts";
import { AnswerSwitchRefused, writeAnswers } from "./answer_switch.ts";
import { appendPolicyChange } from "./policy_change_log.ts";

/** The state of the rule orchestrator-reply in the policy file: on for ALLOW, off for ASK, custom for another verdict or no rule, error when the file did not load. */
export type AnswerSwitch = "on" | "off" | "custom" | "error";

/**
 * The policy file that the host decides by. `current()` and `answerSwitch()` read the file again when its mtime or its size changed.
 * `setAnswers(answers, author)` sets the verdict of `orchestrator-reply` to ALLOW or ASK, writes by rename, appends one PolicyChange line,
 * and resolves with the new answer switch. It rejects with AnswerSwitchRefused, and writes nothing, when the answer switch is custom or error.
 */
export type PolicySource = {
	current(): Policy;
	answerSwitch(): { state: AnswerSwitch; error?: string };
	setAnswers(answers: boolean, author: "engineer"): Promise<AnswerSwitch>;
};

const VERDICTS: Record<string, true> = { ALLOW: true, ASK: true, DENY: true };
const NO_FILE_RULES = policyFromFile({ version: 1, rules: [] });

/** The reason that the data is not a policy file, or null. */
function invalidReason(data: unknown): string | null {
	const file = data as { version?: unknown; rules?: unknown } | null;
	if (typeof file !== "object" || file === null) return "the file is not a JSON object";
	if (file.version !== 1) return `version is ${String(file.version)}, not 1`;
	if (!Array.isArray(file.rules)) return "rules is not a list";
	for (const rule of file.rules as Record<string, unknown>[]) {
		const id = typeof rule?.id === "string" ? rule.id : "?";
		if (typeof rule?.id !== "string") return "a rule has no id";
		if (!Array.isArray(rule.kinds) || !rule.kinds.every((kind) => typeof kind === "string")) return `rule ${id} has no list of kinds`;
		if (typeof rule.verdict !== "string" || VERDICTS[rule.verdict] !== true) return `rule ${id} has the verdict ${String(rule.verdict)}`;
		if (rule.scope !== undefined && rule.scope !== "steer") return `rule ${id} has the scope ${String(rule.scope)}`;
	}
	return null;
}

function switchOf(file: PolicyFile): AnswerSwitch {
	const verdict = file.rules.find((rule) => rule.id === "orchestrator-reply")?.verdict;
	return verdict === "ALLOW" ? "on" : verdict === "ASK" ? "off" : "custom";
}

type Loaded = { policy: Policy; state: AnswerSwitch; error?: string };

function load(file: string): Loaded {
	let data: unknown;
	try {
		data = JSON.parse(readFileSync(file, "utf8"));
	} catch (error) {
		return { policy: NO_FILE_RULES, state: "error", error: error instanceof Error ? error.message : String(error) };
	}
	const reason = invalidReason(data);
	if (reason !== null) return { policy: NO_FILE_RULES, state: "error", error: reason };
	return { policy: policyFromFile(data as PolicyFile), state: switchOf(data as PolicyFile) };
}

/**
 * Open the policy file `file`. When it is missing, copy `defaultFile` to it once; `defaultFile` is never written.
 * A file that does not parse or validate gives the policy with no file rules and the answer switch `error`, and `log` gets the reason once for each change of the file.
 */
export function openPolicySource(o: { file: string; defaultFile: string; now(): number; log?(message: string): void }): PolicySource {
	if (!existsSync(o.file)) copyFileSync(o.defaultFile, o.file, constants.COPYFILE_EXCL);
	const log = o.log ?? ((message: string) => console.error(message));
	let seen: string | undefined;
	let loaded: Loaded = { policy: NO_FILE_RULES, state: "error" };
	const refresh = (): Loaded => {
		let key: string;
		try {
			const { mtimeMs, size } = statSync(o.file);
			key = `${mtimeMs}:${size}`;
		} catch {
			key = "missing";
		}
		if (key === seen) return loaded;
		seen = key;
		loaded = load(o.file);
		if (loaded.state === "error") log(`The policy file ${o.file} does not load, so each steer gets ASK: ${loaded.error}`);
		return loaded;
	};
	return {
		current: () => refresh().policy,
		answerSwitch: () => {
			const { state, error } = refresh();
			return error === undefined ? { state } : { state, error };
		},
		setAnswers: async (answers, author) => {
			const { state } = refresh();
			if (state === "custom" || state === "error") throw new AnswerSwitchRefused(state);
			writeAnswers(o.file, answers);
			seen = undefined;
			const { policy, state: after } = refresh();
			appendPolicyChange(o.file, { answers, author, policy, now: o.now() });
			return after;
		},
	};
}
