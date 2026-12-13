import { escapeAttribute, escapeData } from "../stop_delivery/team_lead_data_quote.ts";
import type { InspectionResult } from "./workspace_inspection.ts";

/**
 * The text of one inspection for the orchestrator: one <workspace-inspection-data> block that holds the question and the answer, or a stated
 * failure. Every text is escaped by the rule of the <team-lead-data> block, so no text of the inspector can close the block or write a tag.
 */
export function quoteInspection(childId: string, question: string, result: InspectionResult): string {
	const rows = result.ok
		? [`question: ${escapeData(question)}`, "answer:", escapeData(result.answer)]
		: [`question: ${escapeData(question)}`, `failed: the inspection gave no answer. reason: ${escapeData(result.reason)}`];
	return [`<workspace-inspection-data childId="${escapeAttribute(childId)}">`, ...rows, "</workspace-inspection-data>"].join("\n");
}
