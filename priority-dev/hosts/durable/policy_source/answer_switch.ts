import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { parsePolicyFile } from "../../../core/policy_execution/policy_file.ts";

/** setAnswers refuses a policy file whose answer switch is custom or error: the engineer edits that file by hand. */
export class AnswerSwitchRefused extends Error {
	readonly state: "custom" | "error";
	constructor(state: "custom" | "error") {
		super(state === "custom" ? "The policy file has no orchestrator-reply rule at ALLOW or ASK. Edit the file." : "The policy file does not load. Edit the file.");
		this.name = "AnswerSwitchRefused";
		this.state = state;
	}
}

type RawRule = { id: string; kinds: string[]; verdict: string; decider?: unknown };

/** The text of the policy file as raw JSON, so a write keeps every field as it is and adds no parser default. */
type RawPolicy = { rules: RawRule[] };

/** Put `data`, with `change` on the rule orchestrator-reply, over `file`. The rename means a reader never sees a half-written file. */
function writeReplyRule(file: string, data: RawPolicy, change: (rule: RawRule) => Partial<RawRule>): void {
	const rules = data.rules.map((rule) => (rule.id === "orchestrator-reply" ? { ...rule, ...change(rule) } : rule));
	writeFileSync(`${file}.tmp`, `${JSON.stringify({ ...data, rules }, null, 2)}\n`);
	renameSync(`${file}.tmp`, file);
}

/**
 * Set the verdict of the rule orchestrator-reply in `file` to ALLOW (`answers` true) or ASK, and keep every other field and rule.
 * A rule that holds a decider gets DECIDE, not ALLOW, and keeps the decider when it goes to ASK.
 */
export function writeAnswers(file: string, answers: boolean): void {
	const data = JSON.parse(readFileSync(file, "utf8")) as RawPolicy;
	const on = (rule: RawRule) => (rule.decider === undefined ? "ALLOW" : "DECIDE");
	writeReplyRule(file, data, (rule) => ({ verdict: answers ? on(rule) : "ASK" }));
}

/**
 * ADR-0056: add the kind `board-post` to the rule orchestrator-reply of a policy file of an earlier version, so the answer switch controls the posts.
 * A file that does not load, has no such rule, or lists the kind already keeps its bytes.
 */
export function addBoardPostKind(file: string): void {
	const text = readFileSync(file, "utf8");
	try {
		parsePolicyFile(text);
	} catch {
		return; // load() of the policy source reports the fault.
	}
	const data = JSON.parse(text) as RawPolicy;
	const lacks = (rule: RawRule) => rule.id === "orchestrator-reply" && !rule.kinds.includes("board-post");
	if (data.rules.some(lacks)) writeReplyRule(file, data, (rule) => ({ kinds: [...rule.kinds, "board-post"] }));
}
