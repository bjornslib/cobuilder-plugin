// An escalation: an answer that hands the stop back to the engineer. It starts with "Escalate:".
// The escalations of one run are counted from its saved answers file, against the labels as the engineer corrected them.
import type { LeadQuestion } from "../team_lead_question.ts";

/** The ids of a run whose answer escalates, and of those the ids whose corrected reference is an answer, not an escalation. */
export type EscalationCount = { escalated: string[]; flagged: string[] };

const ESCALATION = /^\s*escalate:/i;

/** True when the text starts with "Escalate:", in any case, after white space. A failed call (null) is not an escalation. */
export const isEscalation = (text: string | null): boolean => text !== null && ESCALATION.test(text);

/** The escalations of a saved answers file, in the order of the file. An id with no row (a dropped row) counts as escalated, and is never flagged. */
export function escalationsOf(savedAnswers: string, rows: LeadQuestion[]): EscalationCount {
	const references = new Map(rows.map((row) => [row.id, row.reference]));
	const escalated = savedAnswers
		.split("\n")
		.filter((line) => line.trim() !== "")
		.map((line) => JSON.parse(line) as { id: string; answer: string | null })
		.filter((record) => isEscalation(record.answer))
		.map((record) => record.id);
	const flagged = escalated.filter((id) => references.has(id) && !isEscalation(references.get(id) ?? null));
	return { escalated, flagged };
}
