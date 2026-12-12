import type { ChildReading } from "./child_reading.ts";

/** `&`, `<`, and `>` become entities. No text of a team lead can then write a tag, and the orchestrator can undo the rule exactly. */
const escapeData = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const escapeAttribute = (text: string) => escapeData(text).replaceAll('"', "&quot;");

/**
 * The text of one input for the orchestrator. It is one data block: everything that the team lead wrote or that a reading made
 * from it sits inside, escaped, and nothing sits outside. The text starts with the opening tag.
 */
export function quoteTeamLeadData(r: ChildReading): string {
	const lines = [
		`<team-lead-data childId="${escapeAttribute(r.childId)}">`,
		`sessionId: ${escapeData(r.sessionId)}`,
		`leafId: ${escapeData(r.leafId)}`,
		`readingHash: ${escapeData(r.readingHash)}`,
		`transcriptRef: ${escapeData(JSON.stringify(r.transcriptRef))}`,
		`reading: ${escapeData(JSON.stringify(r.reading))}`,
		"lastResponse:",
		escapeData(r.lastResponse),
		"</team-lead-data>",
	];
	return lines.join("\n");
}
