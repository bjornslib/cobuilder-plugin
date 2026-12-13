// The text of score-report.md. It holds ids, scores, and the judge's notes, and never a question, a response, a reference, or an answer.
import type { OrchestratorScore } from "./answer_quality_score.ts";

/** The bar of abort gate 2: the orchestrator mean must reach it. */
export const SCORE_BAR = 0.6;
/** Floating-point slack for the comparison: a mean of 0.6 that sums to 0.5999999999 still reaches the bar. */
const SLACK = 1e-9;

export type RunInfo = { model: string; judge: string; promptPath: string };

export function verdict(mean: number): string {
	if (mean + SLACK >= SCORE_BAR) return `The orchestrator score reaches ${SCORE_BAR.toFixed(2)}.`;
	return `The orchestrator score does not reach ${SCORE_BAR.toFixed(2)}. Abort gate 2 applies: the orchestrator scores under ${SCORE_BAR.toFixed(2)} on a labelled set of at least 80 team-lead questions.`;
}

/** Render the report of one run. The mean is compared with 0.60 before any rounding. */
export function renderScoreReport(score: OrchestratorScore, run: RunInfo): string {
	const { perQuestion, mean, interval, lengthCorrelation } = score;
	const correlation = lengthCorrelation === null ? "n/a (a constant answer size or a constant score)" : lengthCorrelation.toFixed(2);
	return [
		"# Orchestrator answer score",
		"",
		`- Orchestrator model: ${run.model}`,
		`- Judge model: ${run.judge}`,
		`- Judge prompt: \`${run.promptPath}\` (the full prompt text; the judge gets it, the last response, the reference, and the answer)`,
		`- n: ${perQuestion.length}`,
		"",
		"## Result",
		"",
		`- Mean judge score: ${mean.toFixed(3)}`,
		`- 95% interval: ${interval[0].toFixed(3)} to ${interval[1].toFixed(3)} (normal approximation, sample standard deviation, clamped to 0..1)`,
		`- ${verdict(mean)}`,
		`- Length check (does the judge favour long answers): Pearson r of answer characters and score = ${correlation}. A recorded failure is left out of this figure.`,
		"",
		"A recorded failure scores 0 in the mean. The note of the row says which call failed.",
		"",
		"## Questions",
		"",
		"| Id | Score | Judge note |",
		"|---|---|---|",
		...perQuestion.map((row) => `| ${row.id} | ${row.score.toFixed(2)} | ${row.note.replace(/\s+/g, " ").replaceAll("|", "\\|").trim()} |`),
		"",
	].join("\n");
}
