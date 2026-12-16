// The text of the tuned score report: the first run and the tuned run side by side, and the label feedback applied between them.
// It holds ids, scores, counts, paths, and the judge's notes, and never a question, a response, a reference, or an answer.
// A judge note that shares text with its row is withheld, because the judge sees the row's private text.
import type { OrchestratorScore } from "../answer_quality_score.ts";
import { verdict } from "../score_report.ts";
import type { EscalationCount } from "./escalation.ts";
import type { LabelFeedbackCounts } from "./label_feedback.ts";
import type { LeadQuestion } from "../team_lead_question.ts";

export type ReportedRun = { score: OrchestratorScore; model: string; judge: string; promptPath: string };
export type TunedRun = ReportedRun & { instructionsFile: string; answersFile: string; examples: number; sessionsUsed: number };
/** `rows` holds every version of each row whose text a note must not quote: the set before and after the correction. */
export type TunedReportInput = { first: ReportedRun; tuned: TunedRun; labelFeedback: LabelFeedbackCounts; escalations: { first: EscalationCount; tuned: EscalationCount }; rows: LeadQuestion[] };

/** Slice 7 saved no answers, so its figures come from its record, not from a recompute. */
const SLICE_7 = { mean: 0.55, interval: [0.472, 0.629] };

/** A note shares text with its row when it holds this many characters in a row of the row's text. */
const SHARED_LENGTH = 60;
const WITHHELD = "Note withheld: it shares text with the private text of its row.";

const three = (value: number): string => value.toFixed(3);
const cell = (text: string): string => text.replace(/\s+/g, " ").replaceAll("|", "\\|").trim();
/** A note or a row text as the shares-text check compares it: no backticks, quote marks, or asterisks, whitespace collapsed, lowercase. */
const clean = (text: string): string => text.replace(/[`'"\u2018\u2019\u201c\u201d*]/g, "").replace(/\s+/g, " ").toLowerCase();

/** The private texts of each row id, cleaned as the shares-text check cleans a note. */
function privateTexts(rows: LeadQuestion[]): Map<string, string[]> {
	const texts = new Map<string, string[]>();
	for (const row of rows) texts.set(row.id, [...(texts.get(row.id) ?? []), ...[row.question, row.lastResponse, row.reference].map(clean)]);
	return texts;
}

function sharesText(note: string, texts: string[]): boolean {
	const text = clean(note);
	for (let start = 0; start + SHARED_LENGTH <= text.length; start++) {
		const window = text.slice(start, start + SHARED_LENGTH);
		if (texts.some((own) => own.includes(window))) return true;
	}
	return false;
}

function questionRows(first: OrchestratorScore, tuned: OrchestratorScore, rows: LeadQuestion[]): string[] {
	const firstRows = new Map(first.perQuestion.map((row) => [row.id, row]));
	const tunedRows = new Map(tuned.perQuestion.map((row) => [row.id, row]));
	const texts = privateTexts(rows);
	const ids = [...new Set([...firstRows.keys(), ...tunedRows.keys()])];
	const score = (row?: { score: number }): string => (row === undefined ? "n/a" : row.score.toFixed(2));
	const note = (row?: { id: string; note: string }): string => {
		if (row === undefined) return "n/a";
		return sharesText(row.note, texts.get(row.id) ?? []) ? WITHHELD : cell(row.note);
	};
	return ids.map((id) => `| ${id} | ${score(firstRows.get(id))} | ${score(tunedRows.get(id))} | ${note(firstRows.get(id))} | ${note(tunedRows.get(id))} |`);
}

export const escalationLines = (run: string, { escalated, flagged }: EscalationCount): string[] => [
	`- ${run}, answers that escalate to the engineer: ${escalated.length}`,
	`- ${run}, flagged escalations: ${flagged.length === 0 ? "none" : flagged.join(", ")}`,
];

/** Render the report. The tuned mean is compared with 0.60 before any rounding, and the first mean never decides the bar sentence. */
export function renderTunedScoreReport({ first, tuned, labelFeedback, escalations, rows }: TunedReportInput): string {
	const [a, b] = [first.score, tuned.score];
	return [
		"# Orchestrator answer score after tuning",
		"",
		"The first run is the untuned orchestrator prompt, scored from its saved answers. The tuned run is the tuned prompt, on the labels as the engineer corrected them. The judge sees the same prompt in both runs.",
		`Slice 7 scored ${SLICE_7.mean.toFixed(3)} (95% interval ${SLICE_7.interval[0].toFixed(3)} to ${SLICE_7.interval[1].toFixed(3)}) on the labels before the engineer corrected them. Slice 7 saved no answers, so the first run below is a later run of the same untuned prompt, and its figures differ from the slice 7 figures.`,
		"",
		"## Setup",
		"",
		`- Orchestrator model, first run and tuned run: ${first.model} and ${tuned.model}`,
		`- Judge model: ${first.judge}${tuned.judge === first.judge ? "" : ` and ${tuned.judge}`}`,
		`- Judge prompt: \`${first.promptPath}\``,
		`- Tuning file: \`${tuned.instructionsFile}\``,
		`- Saved answers of the tuned run (they give the tuned mean again with no model call): \`${tuned.answersFile}\``,
		`- Tuning examples: ${tuned.examples}`,
		`- Sessions that the tuning examples come from: ${tuned.sessionsUsed}`,
		"",
		"## Label feedback",
		"",
		`- Labels the engineer confirmed as right: ${labelFeedback.label_right}`,
		`- Labels the engineer corrected as wrong: ${labelFeedback.label_wrong}`,
		`- Rows dropped from the set: ${labelFeedback.drop}`,
		`- Rows with an answer that the engineer finds acceptable: ${labelFeedback.answer_acceptable}`,
		`- Rows with no feedback: ${labelFeedback.no_feedback}`,
		"",
		"## Result",
		"",
		`- n, first run and tuned run: ${a.perQuestion.length} and ${b.perQuestion.length}`,
		`- Mean judge score, first run and tuned run: ${three(a.mean)} and ${three(b.mean)}`,
		`- 95% interval, first run and tuned run: ${three(a.interval[0])} to ${three(a.interval[1])} and ${three(b.interval[0])} to ${three(b.interval[1])} (normal approximation, sample standard deviation, clamped to 0..1)`,
		`- First run: ${verdict(a.mean)}`,
		`- Tuned run: ${verdict(b.mean)}`,
		"",
		"A recorded failure scores 0 in the mean. The note of the row says which call failed.",
		"",
		"## Escalations",
		"",
		"An escalation is an answer that starts with \"Escalate:\" and hands the stop back to the engineer. A flagged escalation is on a row whose corrected reference is an answer, not an escalation.",
		"",
		...escalationLines("First run", escalations.first),
		...escalationLines("Tuned run", escalations.tuned),
		"",
		"## Questions",
		"",
		"| Id | First run | Tuned run | First run note | Tuned run note |",
		"|---|---|---|---|---|",
		...questionRows(a, b, rows),
		"",
	].join("\n");
}
