// Applies the engineer's label feedback to the question set. The feedback rows come from the review page: { id, verdict, rightAnswer, note }.
// Run: `node label_feedback.ts <team_lead_questions.jsonl> --feedback <file> --engineer <login> --date <YYYY-MM-DD> --corrected-set <file>`.
// Exit 0 when the corrected set is written, 1 when the feedback cannot be applied (nothing is written), 2 when a file is missing or unreadable.
// Output: the verdict counts only. The error text names a row id, never a question, a response, or a reference.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseQuestionSet, type LeadQuestion } from "../team_lead_question.ts";

export type LabelVerdict = "label_right" | "label_wrong" | "drop" | "answer_acceptable";
export type FeedbackRow = { id: string; verdict: string | null; rightAnswer?: string; note?: string };
export type Confirmation = { confirmedBy: string; confirmedOn: string };
export type LabelFeedbackCounts = Record<LabelVerdict | "no_feedback", number>;

const VERDICTS: readonly string[] = ["label_right", "label_wrong", "drop", "answer_acceptable"];

const noCounts = (): LabelFeedbackCounts => ({ label_right: 0, label_wrong: 0, drop: 0, answer_acceptable: 0, no_feedback: 0 });

/** The verdict of each row id. A verdict of null is a comment, and it leaves the row as it is. */
function verdictsOf(rows: LeadQuestion[], feedback: FeedbackRow[]): Map<string, FeedbackRow> {
	const ids = new Set(rows.map((row) => row.id));
	const byId = new Map<string, FeedbackRow>();
	for (const entry of feedback) {
		if (!ids.has(entry.id)) throw new Error(`feedback id ${entry.id} is not a row of the set`);
		if (byId.has(entry.id)) throw new Error(`feedback id ${entry.id} appears more than once`);
		if (entry.verdict !== null && entry.verdict !== undefined && !VERDICTS.includes(entry.verdict)) throw new Error(`feedback ${entry.id} has a verdict that is not one of ${VERDICTS.join(", ")}`);
		if (entry.verdict === "label_wrong" && (entry.rightAnswer ?? "").trim() === "") throw new Error(`feedback ${entry.id} is label_wrong with no rightAnswer`);
		byId.set(entry.id, entry);
	}
	return byId;
}

/** The set as the engineer corrected it, and how many rows got each verdict. Rows and feedback stay as they are, and each count is of the rows of the original set. */
export function applyLabelFeedback(rows: LeadQuestion[], feedback: FeedbackRow[], confirmation: Confirmation): { rows: LeadQuestion[]; counts: LabelFeedbackCounts } {
	const byId = verdictsOf(rows, feedback);
	const counts = noCounts();
	const kept: LeadQuestion[] = [];
	for (const row of rows) {
		const entry = byId.get(row.id);
		const verdict = (entry?.verdict ?? null) as LabelVerdict | null;
		counts[verdict ?? "no_feedback"] += 1;
		if (verdict === "drop") continue;
		if (verdict === "label_right") kept.push({ ...row, ...confirmation });
		else if (verdict === "label_wrong") kept.push({ ...row, reference: (entry?.rightAnswer ?? "").trim(), ...confirmation });
		else kept.push(row);
	}
	return { rows: kept, counts };
}

/** The feedback rows of the review page file, or null when the file is not a JSON list. The error of the parse is never shown, because it can quote the file. */
export function readFeedback(file: string): FeedbackRow[] | null {
	try {
		const value: unknown = JSON.parse(readFileSync(file, "utf8"));
		return Array.isArray(value) ? (value as FeedbackRow[]) : null;
	} catch {
		return null;
	}
}

function flag(args: string[], name: string): string | undefined {
	const at = args.indexOf(name);
	return at >= 0 ? args[at + 1] : undefined;
}

function main(args: string[]): number {
	const [questions, feedback, engineer, date, out] = [args[0], flag(args, "--feedback"), flag(args, "--engineer"), flag(args, "--date"), flag(args, "--corrected-set")];
	if (questions === undefined || feedback === undefined || engineer === undefined || date === undefined || out === undefined || !existsSync(questions) || !existsSync(feedback)) {
		process.stderr.write("usage: node label_feedback.ts <team_lead_questions.jsonl> --feedback <file> --engineer <login> --date <YYYY-MM-DD> --corrected-set <file>\n");
		return 2;
	}
	const entries = readFeedback(feedback);
	if (entries === null) return 2;
	try {
		const { rows } = parseQuestionSet(readFileSync(questions, "utf8"));
		const result = applyLabelFeedback(rows, entries, { confirmedBy: engineer, confirmedOn: date });
		writeFileSync(out, result.rows.map((row) => `${JSON.stringify(row)}\n`).join(""));
		process.stdout.write(`${JSON.stringify({ ...result.counts, rows: result.rows.length, correctedSet: out })}\n`);
		return 0;
	} catch (error) {
		process.stdout.write(`${JSON.stringify({ ok: false, reason: error instanceof Error ? error.message : "feedback cannot be applied" })}\n`);
		return 1;
	}
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
