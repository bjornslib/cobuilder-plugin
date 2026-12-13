// The text of the tuned score report: the first run and the tuned run side by side, and the label changes between them.
// It holds ids, scores, counts, paths, and the judge's notes, and never a question, a response, a reference, or an answer.
import type { OrchestratorScore } from "../answer_quality_score.ts";
import { verdict } from "../score_report.ts";
import type { EscalationCount } from "./escalation.ts";
import type { LabelChangeCounts } from "./label_changes.ts";

export type ReportedRun = { score: OrchestratorScore; model: string; judge: string; promptPath: string };
export type TunedRun = ReportedRun & { instructionsFile: string; answersFile: string; examples: number; sessionsUsed: number };
export type TunedReportInput = { first: ReportedRun; tuned: TunedRun; labelChanges: LabelChangeCounts; escalations: { first: EscalationCount; tuned: EscalationCount } };

/** Slice 7 saved no answers, so its figures come from its record, not from a recompute. */
const SLICE_7 = { mean: 0.55, interval: [0.472, 0.629] };

const three = (value: number): string => value.toFixed(3);
const cell = (text: string): string => text.replace(/\s+/g, " ").replaceAll("|", "\\|").trim();

function questionRows(first: OrchestratorScore, tuned: OrchestratorScore): string[] {
	const firstRows = new Map(first.perQuestion.map((row) => [row.id, row]));
	const tunedRows = new Map(tuned.perQuestion.map((row) => [row.id, row]));
	const ids = [...new Set([...firstRows.keys(), ...tunedRows.keys()])];
	const score = (row?: { score: number }): string => (row === undefined ? "n/a" : row.score.toFixed(2));
	const note = (row?: { note: string }): string => (row === undefined ? "" : cell(row.note));
	return ids.map((id) => `| ${id} | ${score(firstRows.get(id))} | ${score(tunedRows.get(id))} | ${note(firstRows.get(id))} | ${note(tunedRows.get(id))} |`);
}

export const escalationLines = (run: string, { escalated, flagged }: EscalationCount): string[] => [
	`- ${run}, answers that escalate to the engineer: ${escalated.length}`,
	`- ${run}, flagged escalations: ${flagged.length === 0 ? "none" : flagged.join(", ")}`,
];

/** Render the report. The tuned mean is compared with 0.60 before any rounding, and the first mean never decides the bar sentence. */
export function renderTunedScoreReport({ first, tuned, labelChanges, escalations }: TunedReportInput): string {
	const [a, b] = [first.score, tuned.score];
	return [
		"# Orchestrator answer score after tuning",
		"",
		"The first run is the untuned orchestrator prompt, scored from its saved answers. The tuned run is the tuned prompt, on the labels as the engineer corrected them. The judge sees the same prompt in both runs.",
		`Slice 7 scored ${SLICE_7.mean.toFixed(3)} (95% interval ${SLICE_7.interval[0].toFixed(3)} to ${SLICE_7.interval[1].toFixed(3)}) on the labels before the engineer corrected them. It saved no answers, so this report cannot compute that run again.`,
		"",
		"## Setup",
		"",
		`- Orchestrator model, first run and tuned run: ${first.model} and ${tuned.model}`,
		`- Judge model: ${first.judge}${tuned.judge === first.judge ? "" : ` and ${tuned.judge}`}`,
		`- Judge prompt: \`${first.promptPath}\``,
		`- Orchestrator instructions and examples file: \`${tuned.instructionsFile}\``,
		`- Saved answers of the tuned run (they give the tuned mean again with no model call): \`${tuned.answersFile}\``,
		`- Tuning examples: ${tuned.examples}`,
		`- Sessions that the tuning examples come from: ${tuned.sessionsUsed}`,
		"",
		"## Label changes",
		"",
		`- Labels the engineer confirmed as right: ${labelChanges.label_right}`,
		`- Labels the engineer corrected as wrong: ${labelChanges.label_wrong}`,
		`- Rows dropped from the set: ${labelChanges.drop}`,
		`- Rows with an answer that the engineer finds acceptable: ${labelChanges.answer_acceptable}`,
		`- Rows with no feedback: ${labelChanges.no_feedback}`,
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
		...questionRows(a, b),
		"",
	].join("\n");
}
