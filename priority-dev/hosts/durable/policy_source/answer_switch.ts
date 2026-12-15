import { readFileSync, renameSync, writeFileSync } from "node:fs";

/** setAnswers refuses a policy file whose answer switch is custom or error: the engineer edits that file by hand. */
export class AnswerSwitchRefused extends Error {
	readonly state: "custom" | "error";
	constructor(state: "custom" | "error") {
		super(state === "custom" ? "The policy file has no orchestrator-reply rule at ALLOW or ASK. Edit the file." : "The policy file does not load. Edit the file.");
		this.name = "AnswerSwitchRefused";
		this.state = state;
	}
}

/**
 * Set the verdict of the rule orchestrator-reply in `file` to ALLOW (`answers` true) or ASK, and keep every other field and rule.
 * The new text goes to `<file>.tmp`, and the rename puts it over the file, so a reader never sees a half-written file.
 */
export function writeAnswers(file: string, answers: boolean): void {
	const data = JSON.parse(readFileSync(file, "utf8")) as { rules: { id: string; verdict: string }[] };
	const rules = data.rules.map((rule) => (rule.id === "orchestrator-reply" ? { ...rule, verdict: answers ? "ALLOW" : "ASK" } : rule));
	writeFileSync(`${file}.tmp`, `${JSON.stringify({ ...data, rules }, null, 2)}\n`);
	renameSync(`${file}.tmp`, file);
}
