import { type ChildReading, noJudgement } from "./child_reading.ts";

/** `&`, `<`, and `>` become entities. No text of a team lead can then write a tag, and the orchestrator can undo the rule exactly. */
export const escapeData = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export const escapeAttribute = (text: string) => escapeData(text).replaceAll('"', "&quot;");

/** One data block: the opening tag with the id of the team lead, the escaped rows, and the closing tag. Nothing sits outside it. */
const dataBlock = (childId: string, rows: string[]) => [`<team-lead-data childId="${escapeAttribute(childId)}">`, ...rows, "</team-lead-data>"].join("\n");

/** What the host knows of a stop before any reading of it. */
export type StopFacts = Pick<ChildReading, "childId" | "sessionId" | "leafId" | "transcriptRef" | "lastResponse">;

/** The first row of a block that holds only a reading, of a stop that the orchestrator already has. */
export const LATE_READING_ROW = "the reading of an earlier stop";

const idRows = (s: Pick<ChildReading, "sessionId" | "leafId">) => [`sessionId: ${escapeData(s.sessionId)}`, `leafId: ${escapeData(s.leafId)}`];
const hashRow = (r: ChildReading) => `readingHash: ${escapeData(r.readingHash)}`;
const readingRow = (reading: string) => `reading: ${escapeData(reading)}`;

/** What a reading gave. An abstention judged nothing, so it says not read; a digest that it made stays. */
function readingRows({ reading }: ChildReading): string[] {
	const why = noJudgement(reading);
	if (why === undefined) return [readingRow(JSON.stringify(reading))];
	return [readingRow(`not read: ${why}`), ...(reading.digest ? [`digest: ${escapeData(JSON.stringify(reading.digest))}`] : [])];
}

const stopBlock = (s: StopFacts, hashRows: string[], rows: string[]) =>
	dataBlock(s.childId, [...idRows(s), ...hashRows, `transcriptRef: ${escapeData(JSON.stringify(s.transcriptRef))}`, ...rows, "lastResponse:", escapeData(s.lastResponse)]);

/**
 * The text of one input for the orchestrator: a stop of a team lead with its Reading. Everything that the team lead wrote or that a reading made
 * from it sits inside the block, escaped. The text starts with the opening tag.
 */
export function quoteTeamLeadData(r: ChildReading): string {
	return stopBlock(r, [hashRow(r)], readingRows(r));
}

/** The input of a stop whose reading is not there, with `why` in its place. */
export function quoteUnreadStop(stop: StopFacts, why: string): string {
	return stopBlock(stop, [], [readingRow(why)]);
}

/** The input of a stop whose session cannot be read. The cause stands where the last response would. */
export function quoteUnreadSession(childId: string, cause: string): string {
	return dataBlock(childId, ["The team lead stopped.", "lastResponse:", escapeData(`(Its session could not be read: ${cause})`)]);
}

/** The reading of a stop that went without it: the Reading, or why there is none. */
export function quoteLateReading(stop: Pick<ChildReading, "childId" | "sessionId" | "leafId">, reading: ChildReading | string): string {
	const rows = typeof reading === "string" ? [readingRow(reading)] : [hashRow(reading), ...readingRows(reading)];
	return dataBlock(stop.childId, [LATE_READING_ROW, ...idRows(stop), ...rows]);
}

/** A reading that no host finished. The host knows only the leaf of its stop. */
export function quoteCutOffReading(childId: string, leafId: string, why: string): string {
	return dataBlock(childId, [LATE_READING_ROW, `leafId: ${escapeData(leafId)}`, readingRow(`not read: ${why}`)]);
}

/** The lines of `sessionTranscript` for the orchestrator: one block, one escaped row for each raw line, in order. */
export function quoteTranscriptLines(childId: string, lines: string[]): string {
	return dataBlock(childId, lines.map(escapeData));
}
