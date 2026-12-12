// The check of the team-lead question set: the count, the reference answers, and the engineer's confirmations.
// Run: `node team_lead_question.ts <file>`. Exit 0 when the set is good, 1 when it is not, 2 when there is no file to read.
// The output holds row ids and line numbers only. The question, response, and reference text stay in the set.
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** The least number of rows that a good set holds. */
export const MIN_QUESTIONS = 80;

/** One team-lead question from a real Pi stop, with the reference answer that the engineer confirmed. */
export type LeadQuestion = {
	id: string;
	/** The Pi session file that holds the stop. */
	sessionFile: string;
	/** The session entry id of the stop. */
	leafId: string;
	/** The question that the stop puts to the engineer. */
	question: string;
	/** The whole text of the last response of the stop. */
	lastResponse: string;
	/** The engineer's own next message in that session. */
	reference: string;
	confirmedBy: string;
	/** The ISO date of the confirmation. */
	confirmedOn: string;
};

/** What `checkQuestionSet` reports. Every list holds row ids in the order of the rows, and each id once. */
export type QuestionSetCheck = {
	count: number;
	missingReference: string[];
	missingConfirmation: string[];
	missingOrigin: string[];
	duplicateIds: string[];
	ok: boolean;
};

export type BadLine = { line: number; reason: string };
export type ParsedQuestionSet = { rows: LeadQuestion[]; badLines: BadLine[] };

const FIELDS = ["id", "sessionFile", "leafId", "question", "lastResponse", "reference", "confirmedBy", "confirmedOn"] as const;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?$/;

const blank = (text: string): boolean => text.trim() === "";

function isIsoDate(text: string): boolean {
	const match = ISO_DATE.exec(text);
	if (match === null) return false;
	const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
	const date = new Date(Date.UTC(year, month - 1, day));
	return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const idsWhere = (rows: LeadQuestion[], test: (row: LeadQuestion) => boolean): string[] => [...new Set(rows.filter(test).map((row) => row.id))];

function repeatedIds(rows: LeadQuestion[]): string[] {
	const seen = new Set<string>();
	const repeated = new Set<string>();
	for (const row of rows) {
		if (seen.has(row.id)) repeated.add(row.id);
		seen.add(row.id);
	}
	return [...repeated];
}

/** Count the rows, and name each row that lacks a reference, a confirmation, or an origin. */
export function checkQuestionSet(rows: LeadQuestion[]): QuestionSetCheck {
	const missingReference = idsWhere(rows, (row) => blank(row.reference));
	const missingConfirmation = idsWhere(rows, (row) => blank(row.confirmedBy) || !isIsoDate(row.confirmedOn));
	const missingOrigin = idsWhere(rows, (row) => blank(row.sessionFile) || blank(row.leafId));
	const duplicateIds = repeatedIds(rows);
	const ok = rows.length >= MIN_QUESTIONS && [missingReference, missingConfirmation, missingOrigin, duplicateIds].every((list) => list.length === 0);
	return { count: rows.length, missingReference, missingConfirmation, missingOrigin, duplicateIds, ok };
}

function badField(value: unknown): string | null {
	if (typeof value !== "object" || value === null || Array.isArray(value)) return "not an object";
	const record = value as Record<string, unknown>;
	for (const field of FIELDS) {
		if (!(field in record)) return `missing field ${field}`;
		if (typeof record[field] !== "string") return `field ${field} is not a string`;
	}
	return null;
}

/** Read the jsonl, one row for each line. A line that is not a complete row goes to `badLines` by its number, with a reason that holds no line text. */
export function parseQuestionSet(text: string): ParsedQuestionSet {
	const rows: LeadQuestion[] = [];
	const badLines: BadLine[] = [];
	text.split("\n").forEach((raw, index) => {
		if (blank(raw)) return;
		let value: unknown;
		try {
			value = JSON.parse(raw);
		} catch {
			badLines.push({ line: index + 1, reason: "not JSON" });
			return;
		}
		const reason = badField(value);
		if (reason !== null) {
			badLines.push({ line: index + 1, reason });
			return;
		}
		const record = value as Record<string, string>;
		rows.push(Object.fromEntries(FIELDS.map((field) => [field, record[field]])) as LeadQuestion);
	});
	return { rows, badLines };
}

function main(args: string[]): number {
	const file = args[0];
	if (file === undefined || !existsSync(file)) {
		process.stderr.write("usage: node team_lead_question.ts <team_lead_questions.jsonl>\n");
		return 2;
	}
	const { rows, badLines } = parseQuestionSet(readFileSync(file, "utf8"));
	const check = checkQuestionSet(rows);
	const ok = check.ok && badLines.length === 0;
	process.stdout.write(`${JSON.stringify({ ...check, ok, badLines })}\n`);
	return ok ? 0 : 1;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
