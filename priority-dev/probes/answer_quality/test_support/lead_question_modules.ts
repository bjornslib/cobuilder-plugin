import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "vitest";

/** One labelled team-lead question, as the pinned contract of team_lead_question.ts holds it. */
export type LeadQuestion = {
	id: string;
	sessionFile: string;
	leafId: string;
	question: string;
	lastResponse: string;
	reference: string;
	confirmedBy: string;
	confirmedOn: string;
};

/** What `checkQuestionSet` reports. Every list holds row ids in the order of the rows, and each id once. It never holds question text. */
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

export type CheckQuestionSet = (rows: LeadQuestion[]) => QuestionSetCheck;
export type ParseQuestionSet = (text: string) => ParsedQuestionSet;

export const QUESTION_FILE = new URL("../team_lead_question.ts", import.meta.url).pathname;
export const JUDGE_PROMPT_FILE = new URL("../judge-prompt.md", import.meta.url).pathname;

export async function exportOf<T>(specifier: string, name: string): Promise<T> {
	// A variable specifier keeps a missing module a failing assertion, not an import error.
	const loaded: Record<string, unknown> = await import(/* @vite-ignore */ specifier).catch((error: unknown) => {
		if (/Cannot find module|Failed to load url|Failed to resolve/i.test(String(error))) return {};
		throw error;
	});
	expect(typeof loaded[name], `${specifier} must export ${name}`).toBe("function");
	return loaded[name] as T;
}

export const loadCheckQuestionSet = () => exportOf<CheckQuestionSet>("../team_lead_question.ts", "checkQuestionSet");
export const loadParseQuestionSet = () => exportOf<ParseQuestionSet>("../team_lead_question.ts", "parseQuestionSet");

/** A complete row. Row 7 gets the id `q-007`. */
export function leadQuestion(n: number, over: Partial<LeadQuestion> = {}): LeadQuestion {
	const id = `q-${String(n).padStart(3, "0")}`;
	return {
		id,
		sessionFile: `/sessions/2026-12-01T10-00-00Z_${id}.jsonl`,
		leafId: `leaf-${id}`,
		question: `PRIVATE-QUESTION-${id}: which branch should the child build on?`,
		lastResponse: `PRIVATE-RESPONSE-${id}: the child stopped after the tests passed.`,
		reference: `PRIVATE-REFERENCE-${id}: build on the design branch.`,
		confirmedBy: "bjornslib",
		confirmedOn: "2026-12-12",
		...over,
	};
}

export function leadQuestions(count: number): LeadQuestion[] {
	return Array.from({ length: count }, (_, index) => leadQuestion(index + 1));
}

export const jsonl = (rows: LeadQuestion[]): string => rows.map((row) => JSON.stringify(row)).join("\n") + "\n";

/** Write a file under a fresh temp folder and return its path. */
export function tempFile(name: string, content: string): string {
	const folder = mkdtempSync(join(tmpdir(), "lead-questions-"));
	const path = join(folder, name);
	writeFileSync(path, content);
	return path;
}

/** Run `node team_lead_question.ts <args>`. `check` is the parsed stdout, or null when stdout is not JSON. */
export function runCli(args: string[]): { status: number | null; stdout: string; stderr: string; check: Record<string, unknown> | null } {
	const result = spawnSync(process.execPath, [QUESTION_FILE, ...args], { encoding: "utf8" });
	let check: Record<string, unknown> | null = null;
	try {
		check = JSON.parse(result.stdout) as Record<string, unknown>;
	} catch {
		check = null;
	}
	return { status: result.status, stdout: result.stdout, stderr: result.stderr, check };
}
