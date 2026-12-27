import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { type FileRule, parsePolicyFile } from "../../../core/policy_execution/policy_file.ts";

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

const BOARD_STEER_RULE: FileRule = { id: "board-steer", kinds: ["board-steer"], verdict: "ALLOW" };

/** Put `data`, with the rules `rules`, over `file`. The rename means a reader never sees a half-written file. */
function writeRules(file: string, data: RawPolicy, rules: RawRule[]): void {
	writeFileSync(`${file}.tmp`, `${JSON.stringify({ ...data, rules }, null, 2)}\n`);
	renameSync(`${file}.tmp`, file);
}

/** Put `data`, with `change` on the rule orchestrator-reply, over `file`. */
function writeReplyRule(file: string, data: RawPolicy, change: (rule: RawRule) => Partial<RawRule>): void {
	writeRules(file, data, data.rules.map((rule) => (rule.id === "orchestrator-reply" ? { ...rule, ...change(rule) } : rule)));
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

/** The raw JSON of a policy file that loads, or null: load() of the policy source reports the fault. */
function loadable(file: string): RawPolicy | null {
	const text = readFileSync(file, "utf8");
	try {
		parsePolicyFile(text);
	} catch {
		return null;
	}
	return JSON.parse(text) as RawPolicy;
}

/**
 * ADR-0056: add the kind `board-post` to the rule orchestrator-reply of a policy file of an earlier version, so the answer switch controls the posts.
 * A file that does not load, has no such rule, or lists the kind already keeps its bytes.
 */
export function addBoardPostKind(file: string): void {
	const data = loadable(file);
	const lacks = (rule: RawRule) => rule.id === "orchestrator-reply" && !rule.kinds.includes("board-post");
	if (data?.rules.some(lacks)) writeReplyRule(file, data, (rule) => ({ kinds: [...rule.kinds, "board-post"] }));
}

/**
 * Append the rule `board-steer` to a policy file of an earlier version.
 * A file that does not load, or has a rule with that id or for that kind, keeps its bytes: the engineer decided it.
 */
export function addBoardSteerRule(file: string): void {
	const data = loadable(file);
	if (data === null || data.rules.some((rule) => rule.id === BOARD_STEER_RULE.id || rule.kinds.includes("board-steer"))) return;
	writeRules(file, data, [...data.rules, BOARD_STEER_RULE]);
}
