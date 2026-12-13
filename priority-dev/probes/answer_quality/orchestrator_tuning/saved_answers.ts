// Scores a run again from its saved answers file, with no model call. `scoreOrchestrator` writes the file: one JSON line for each row, { id, answer, judgeReply }.
// The error text names a line number, never the text of a line.
import { failure, JUDGE_FAILED, ORCHESTRATOR_FAILED, parseJudgeReply, summarize, type OrchestratorScore, type RowResult } from "../answer_quality_score.ts";

const textOrNull = (value: unknown): string | null | undefined => (value === null || typeof value === "string" ? value : undefined);

function rowOf(line: string, number: number): RowResult {
	let value: unknown;
	try {
		value = JSON.parse(line);
	} catch {
		throw new Error(`saved answers line ${number} is not JSON`);
	}
	const record = typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
	const [id, answer, reply] = [record.id, textOrNull(record.answer), textOrNull(record.judgeReply)];
	if (typeof id !== "string" || id === "" || answer === undefined || reply === undefined) throw new Error(`saved answers line ${number} has no id, answer, and judgeReply`);
	if (answer === null) return failure(id, ORCHESTRATOR_FAILED);
	const parsed = reply === null ? null : parseJudgeReply(reply);
	return parsed === null ? failure(id, JUDGE_FAILED, answer) : { entry: { id, ...parsed }, answer, judgeReply: reply };
}

/** The score of a saved answers file: the same per-question scores, mean, interval, and length correlation as the run that saved it. */
export function recomputeScore(savedAnswers: string): OrchestratorScore {
	const rows: RowResult[] = [];
	savedAnswers.split("\n").forEach((line, index) => {
		if (line.trim() !== "") rows.push(rowOf(line, index + 1));
	});
	if (rows.length === 0) throw new Error("saved answers hold no rows");
	const ids = new Set(rows.map((row) => row.entry.id));
	if (ids.size !== rows.length) throw new Error("saved answers hold an id more than once");
	return summarize(rows);
}
