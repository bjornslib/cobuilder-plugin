import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
	JUDGE_PROMPT_FILE,
	jsonl,
	leadQuestion,
	leadQuestions,
	loadCheckQuestionSet,
	loadParseQuestionSet,
	runCli,
	tempFile,
} from "./test_support/lead_question_modules.ts";

describe("checkQuestionSet, the count and the labels of the team-lead question set", () => {
	it("accepts exactly 80 complete rows", async () => {
		const checkQuestionSet = await loadCheckQuestionSet();
		expect(checkQuestionSet(leadQuestions(80))).toEqual({
			count: 80,
			missingReference: [],
			missingConfirmation: [],
			missingOrigin: [],
			duplicateIds: [],
			ok: true,
		});
	});

	it("rejects 79 rows, and counts them", async () => {
		const check = (await loadCheckQuestionSet())(leadQuestions(79));
		expect(check.count).toBe(79);
		expect(check.ok).toBe(false);
	});

	it("rejects an empty set", async () => {
		const check = (await loadCheckQuestionSet())([]);
		expect(check.count).toBe(0);
		expect(check.ok).toBe(false);
	});

	it("names each row with an empty or blank reference and rejects the set", async () => {
		const rows = leadQuestions(85);
		rows[2] = leadQuestion(3, { reference: "" });
		rows[40] = leadQuestion(41, { reference: "   \n " });
		const check = (await loadCheckQuestionSet())(rows);
		expect(check.missingReference).toEqual(["q-003", "q-041"]);
		expect(check.ok).toBe(false);
	});

	it("names each row without a confirming engineer", async () => {
		const rows = leadQuestions(80);
		rows[9] = leadQuestion(10, { confirmedBy: "" });
		const check = (await loadCheckQuestionSet())(rows);
		expect(check.missingConfirmation).toEqual(["q-010"]);
		expect(check.ok).toBe(false);
	});

	it("names each row whose confirmation date is empty or is not an ISO date", async () => {
		const rows = leadQuestions(90);
		rows[0] = leadQuestion(1, { confirmedOn: "" });
		rows[1] = leadQuestion(2, { confirmedOn: "yesterday" });
		rows[2] = leadQuestion(3, { confirmedOn: "2026-13-45" });
		rows[3] = leadQuestion(4, { confirmedOn: "2026-12-12T09:30:00.000Z" });
		rows[4] = leadQuestion(5, { confirmedOn: "2026-12-12" });
		const check = (await loadCheckQuestionSet())(rows);
		expect(check.missingConfirmation).toEqual(["q-001", "q-002", "q-003"]);
		expect(check.ok).toBe(false);
	});

	it("names each row that does not point to a Pi session file and a leaf", async () => {
		const rows = leadQuestions(80);
		rows[5] = leadQuestion(6, { sessionFile: "" });
		rows[6] = leadQuestion(7, { leafId: "" });
		const check = (await loadCheckQuestionSet())(rows);
		expect(check.missingOrigin).toEqual(["q-006", "q-007"]);
		expect(check.ok).toBe(false);
	});

	it("names each repeated id once, and rejects the set", async () => {
		const rows = leadQuestions(80);
		rows[10] = leadQuestion(1);
		rows[11] = leadQuestion(1);
		rows[12] = leadQuestion(20);
		const check = (await loadCheckQuestionSet())(rows);
		expect(check.duplicateIds).toEqual(["q-001", "q-020"]);
		expect(check.ok).toBe(false);
	});

	it("keeps the ids of the lists free of question text", async () => {
		const rows = leadQuestions(80);
		rows[0] = leadQuestion(1, { reference: "" });
		const check = (await loadCheckQuestionSet())(rows);
		expect(JSON.stringify(check)).not.toContain("PRIVATE-");
		expect(check.missingReference).toEqual(["q-001"]);
	});
});

describe("parseQuestionSet, one LeadQuestion for each line of the jsonl", () => {
	it("reads every line as one row, in order", async () => {
		const parseQuestionSet = await loadParseQuestionSet();
		const rows = leadQuestions(3);
		expect(parseQuestionSet(jsonl(rows))).toEqual({ rows, badLines: [] });
	});

	it("skips blank lines and still counts them in the line numbers", async () => {
		const parseQuestionSet = await loadParseQuestionSet();
		const [first, second] = leadQuestions(2);
		const parsed = parseQuestionSet(`${JSON.stringify(first)}\n\n${JSON.stringify(second)}\n`);
		expect(parsed.rows).toEqual([first, second]);
		expect(parsed.badLines).toEqual([]);
	});

	it("reports a line that is not JSON by its line number", async () => {
		const parseQuestionSet = await loadParseQuestionSet();
		const [first, second] = leadQuestions(2);
		const parsed = parseQuestionSet([JSON.stringify(first), "{not json", JSON.stringify(second)].join("\n"));
		expect(parsed.rows).toEqual([first, second]);
		expect(parsed.badLines.map((bad) => bad.line)).toEqual([2]);
		expect(typeof parsed.badLines[0]?.reason).toBe("string");
	});

	it("reports a line that lacks a field or holds a field of another type", async () => {
		const parseQuestionSet = await loadParseQuestionSet();
		const [first] = leadQuestions(1);
		const { reference: _dropped, ...noReference } = leadQuestion(2);
		const parsed = parseQuestionSet(
			[
				JSON.stringify(first),
				JSON.stringify(noReference),
				JSON.stringify({ ...leadQuestion(3), confirmedOn: 20261212 }),
				JSON.stringify(["not", "an", "object"]),
			].join("\n"),
		);
		expect(parsed.rows).toEqual([first]);
		expect(parsed.badLines.map((bad) => bad.line)).toEqual([2, 3, 4]);
	});

	it("keeps a row with an empty reference, so the check can name it", async () => {
		const parseQuestionSet = await loadParseQuestionSet();
		const empty = leadQuestion(1, { reference: "" });
		const parsed = parseQuestionSet(jsonl([empty]));
		expect(parsed.rows).toEqual([empty]);
		expect(parsed.badLines).toEqual([]);
	});

	it("reads an empty file as no rows and no bad lines", async () => {
		const parsed = (await loadParseQuestionSet())("");
		expect(parsed).toEqual({ rows: [], badLines: [] });
	});
});

describe("team_lead_question.ts as a command: node team_lead_question.ts <file>", () => {
	it("prints the check and exits 0 for a file of 80 complete rows", () => {
		const file = tempFile("team_lead_questions.jsonl", jsonl(leadQuestions(80)));
		const run = runCli([file]);
		expect(run.status).toBe(0);
		expect(run.check).toMatchObject({ count: 80, ok: true, missingReference: [], missingConfirmation: [], missingOrigin: [], duplicateIds: [], badLines: [] });
	});

	it("prints the check and exits 1 for a file of 79 rows", () => {
		const file = tempFile("team_lead_questions.jsonl", jsonl(leadQuestions(79)));
		const run = runCli([file]);
		expect(run.check).toMatchObject({ count: 79, ok: false });
		expect(run.status).toBe(1);
	});

	it("exits 1 and names the row when one reference is missing", () => {
		const rows = leadQuestions(80);
		rows[79] = leadQuestion(80, { reference: "" });
		const run = runCli([tempFile("team_lead_questions.jsonl", jsonl(rows))]);
		expect(run.check).toMatchObject({ missingReference: ["q-080"], ok: false });
		expect(run.status).toBe(1);
	});

	it("exits 1 when 80 rows are good but one line is bad, and names the line", () => {
		const text = jsonl(leadQuestions(80)) + "{broken\n";
		const run = runCli([tempFile("team_lead_questions.jsonl", text)]);
		expect(run.check).toMatchObject({ count: 80, ok: false });
		expect((run.check?.badLines as { line: number }[] | undefined)?.map((bad) => bad.line)).toEqual([81]);
		expect(run.status).toBe(1);
	});

	it("prints no question, response, or reference text, for a good or a bad file", () => {
		const secret = "PRIVATE-LINE-TEXT";
		const good = runCli([tempFile("a.jsonl", jsonl(leadQuestions(80)))]);
		const bad = runCli([tempFile("b.jsonl", jsonl(leadQuestions(5)) + `{"question": "${secret}", broken\n`)]);
		expect(good.status).toBe(0);
		expect(bad.check).not.toBeNull();
		for (const run of [good, bad]) {
			expect(run.stdout + run.stderr).not.toContain("PRIVATE-");
		}
	});

	it("exits 2 when no path is given", () => {
		const run = runCli([]);
		expect(run.status).toBe(2);
		expect(run.stdout).toBe("");
	});

	it("exits 2 when the file does not exist", () => {
		const run = runCli(["/nonexistent/priority-dev/team_lead_questions.jsonl"]);
		expect(run.status).toBe(2);
		expect(run.stdout).toBe("");
	});
});

describe("judge-prompt.md, the named judge model and its prompt", () => {
	const read = (): string => {
		try {
			return readFileSync(JUDGE_PROMPT_FILE, "utf8");
		} catch {
			return "";
		}
	};

	it("holds one judge_model line that names a model", () => {
		const lines = read().split("\n").filter((line) => /^judge_model:/.test(line));
		expect(lines).toHaveLength(1);
		expect(lines[0]).toMatch(/^judge_model:\s*\S+/);
	});

	it("holds the prompt text after the judge_model line", () => {
		const body = read().split("\n").filter((line) => !/^judge_model:/.test(line)).join("\n").trim();
		expect(body.length).toBeGreaterThan(0);
	});
});
