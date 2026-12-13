// The text of inspection-report.md: the tuned run and the run with workspace inspection side by side, the inspection counts, and the escalations.
// It holds ids, scores, counts, reasons, models, and paths, and never a question, a response, a reference, an answer, or an inspection.
import type { OrchestratorScore } from "../answer_quality_score.ts";
import type { EscalationCount } from "../orchestrator_tuning/escalation.ts";
import { escalationLines } from "../orchestrator_tuning/tuned_score_report.ts";
import { verdict } from "../score_report.ts";

/** The counts of the inspection run, from its saved answers. `noWorkspace` maps each id with no replay to its reason. */
export type InspectionCounts = { inspected: string[]; failed: string[]; noWorkspace: Record<string, string> };

export type InspectionReportInput = {
	setup: { model: string; judge: string; promptPath: string; inspectorModel: string; mode: string; instructionsFile: string; tunedAnswersFile: string; answersFile: string };
	tuned: OrchestratorScore;
	inspection: OrchestratorScore;
	counts: InspectionCounts;
	escalations: { tuned: EscalationCount; inspection: EscalationCount };
};

const three = (value: number): string => value.toFixed(3);

function questionRows(tuned: OrchestratorScore, inspection: OrchestratorScore, inspected: Set<string>): string[] {
	const [tunedRows, inspectionRows] = [new Map(tuned.perQuestion.map((row) => [row.id, row])), new Map(inspection.perQuestion.map((row) => [row.id, row]))];
	const score = (row?: { score: number }): string => (row === undefined ? "n/a" : row.score.toFixed(2));
	const ids = [...new Set([...tunedRows.keys(), ...inspectionRows.keys()])];
	return ids.map((id) => `| ${id} | ${score(tunedRows.get(id))} | ${score(inspectionRows.get(id))} | ${inspected.has(id) ? "yes" : "no"} |`);
}

const runLines = (run: string, score: OrchestratorScore): string[] => [
	`- ${run}: n ${score.perQuestion.length}, mean ${three(score.mean)}, 95% interval ${three(score.interval[0])} to ${three(score.interval[1])}`,
	`- ${run}: ${verdict(score.mean)}`,
];

/** Render the report. Each mean is compared with 0.60 before any rounding. */
export function renderInspectionReport({ setup, tuned, inspection, counts, escalations }: InspectionReportInput): string {
	const missing = Object.entries(counts.noWorkspace);
	return [
		"# Orchestrator answer score with workspace inspection",
		"",
		"The tuned run is the tuned prompt, scored again from its saved answers. In the inspection run the same prompt may ask once for each stop to inspect the workspace of the team lead, and a fresh read-only Pi session answers.",
		"The replay of a workspace holds only the committed files of the newest commit, on any ref, before the stop. An edit that was not committed at the stop is missing from it.",
		"",
		"## Setup",
		"",
		`- Orchestrator model: ${setup.model}`,
		`- Judge model: ${setup.judge}`,
		`- Judge prompt: \`${setup.promptPath}\``,
		`- Inspector model: ${setup.inspectorModel}`,
		`- Orchestrator instructions and examples file: \`${setup.instructionsFile}\``,
		`- Inspection mode: ${setup.mode}`,
		`- Saved answers of the tuned run: \`${setup.tunedAnswersFile}\``,
		`- Saved answers of the inspection run: \`${setup.answersFile}\``,
		"",
		"## Result",
		"",
		...runLines("Tuned run", tuned),
		...runLines("Inspection run", inspection),
		"",
		"A recorded failure scores 0 in the mean. The interval is a normal approximation, with the sample standard deviation, clamped to 0..1.",
		"",
		"## Inspections",
		"",
		`- Inspections asked: ${counts.inspected.length}`,
		`- Inspections that failed: ${counts.failed.length}`,
		`- Rows with no workspace: ${missing.length}`,
		...missing.map(([id, reason]) => `  - ${id}: ${reason}`),
		"",
		"## Escalations",
		"",
		"An escalation is an answer that hands the stop back to the engineer. A flagged escalation is on a row whose corrected reference is an answer.",
		"",
		...escalationLines("Tuned run", escalations.tuned),
		...escalationLines("Inspection run", escalations.inspection),
		"",
		"## Questions",
		"",
		"| Id | Tuned run | Inspection run | Inspected |",
		"|---|---|---|---|",
		...questionRows(tuned, inspection, new Set(counts.inspected)),
		"",
	].join("\n");
}
