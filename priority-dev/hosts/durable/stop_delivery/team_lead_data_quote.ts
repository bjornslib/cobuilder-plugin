import type { ChildReading } from "./child_reading.ts";

/** `&`, `<`, and `>` become entities. No text of a team lead can then write a tag, and the orchestrator can undo the rule exactly. */
export const escapeData = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export const escapeAttribute = (text: string) => escapeData(text).replaceAll('"', "&quot;");

/** One data block: the opening tag with the id of the team lead, the escaped rows, and the closing tag. Nothing sits outside it. */
const dataBlock = (childId: string, rows: string[]) => [`<team-lead-data childId="${escapeAttribute(childId)}">`, ...rows, "</team-lead-data>"].join("\n");

/**
 * The text of one input for the orchestrator: a stop of a team lead. Everything that the team lead wrote or that a reading made
 * from it sits inside the block, escaped. The text starts with the opening tag.
 */
export function quoteTeamLeadData(r: ChildReading): string {
	return dataBlock(r.childId, [
		`sessionId: ${escapeData(r.sessionId)}`,
		`leafId: ${escapeData(r.leafId)}`,
		`readingHash: ${escapeData(r.readingHash)}`,
		`transcriptRef: ${escapeData(JSON.stringify(r.transcriptRef))}`,
		`reading: ${escapeData(JSON.stringify(r.reading))}`,
		"lastResponse:",
		escapeData(r.lastResponse),
	]);
}

/** The lines of `sessionTranscript` for the orchestrator: one block, one escaped row for each raw line, in order. */
export function quoteTranscriptLines(childId: string, lines: string[]): string {
	return dataBlock(childId, lines.map(escapeData));
}
