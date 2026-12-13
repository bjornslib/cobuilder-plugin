// The tuned orchestrator prompt: the base task of the orchestrator, the engineer's instructions, the tuning examples, and then the stop to answer.
import { ORCHESTRATOR_TASK } from "../answer_quality_score.ts";
import type { LeadQuestion } from "../team_lead_question.ts";
import type { TuningExample } from "./tuning_examples.ts";

export type OrchestratorTuning = { instructions: string; examples: TuningExample[] };

const stopText = (question: string, lastResponse: string): string[] => ["QUESTION TO THE ENGINEER:", question, "", "TEAM LEAD RESPONSE:", lastResponse];

const exampleText = (example: TuningExample, position: number): string =>
	[`EXAMPLE ${position + 1}`, ...stopText(example.question, example.lastResponse), "", "THE ENGINEER'S REPLY:", example.reply].join("\n");

/** The prompt of one row. It holds the question and the last response of the row, and nothing else of the row: no reference, origin, or confirmation. */
export function tunedOrchestratorPrompt(tuning: OrchestratorTuning): (row: LeadQuestion) => string {
	const head = [...ORCHESTRATOR_TASK, "", "RULES OF THE ENGINEER:", tuning.instructions.trim(), ...tuning.examples.flatMap((example, position) => ["", exampleText(example, position)])];
	return (row) => [...head, "", "NOW THE STOP TO ANSWER", ...stopText(row.question, row.lastResponse)].join("\n");
}
