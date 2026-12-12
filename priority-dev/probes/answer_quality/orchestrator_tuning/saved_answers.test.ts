import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { runWithFakeClient } from "../test_support/fake_client_module.ts";
import { exportOf, jsonl, leadQuestions, tempFile, type LeadQuestion } from "../test_support/lead_question_modules.ts";
import { JUDGE_MODEL, judgeReply, ORCHESTRATOR_MODEL, scriptedClient, type ModelClient, type Script } from "../test_support/scripted_model_client.ts";

// Slice 20. The scorer saves each row's answer and judge reply, and the saved file gives the same mean and interval again, with no model call.
type Score = { perQuestion: { id: string; score: number; note: string }[]; mean: number; interval: [number, number]; lengthCorrelation: number | null };
type ScoreOrchestrator = (questions: LeadQuestion[], model: string, judge: string, client: ModelClient, options?: { answersFile?: string }) => Promise<Score>;
type RecomputeScore = (savedAnswers: string) => Score;
type SavedRow = { id: string; answer: string | null; judgeReply: string | null };

const SCORE_FILE = new URL("../answer_quality_score.ts", import.meta.url).pathname;
const loadScore = () => exportOf<ScoreOrchestrator>("../answer_quality_score.ts", "scoreOrchestrator");
const loadRecompute = () => exportOf<RecomputeScore>("../orchestrator_tuning/saved_answers.ts", "recomputeScore");

/** The text of a file, or "" when the run wrote none, so that a missing file fails an assertion and not a read. */
const readText = (path: string): string => (existsSync(path) ? readFileSync(path, "utf8") : "");

const savedRows = (path: string): SavedRow[] =>
	readText(path)
		.split("\n")
		.filter((line) => line !== "")
		.map((line) => JSON.parse(line) as SavedRow);

const newAnswersPath = (): string => join(dirname(tempFile("keep.txt", "")), "answers.jsonl");

async function scoreAndSave(rows: LeadQuestion[], script: Script): Promise<{ result: Score; path: string }> {
	const scoreOrchestrator = await loadScore();
	const { client } = scriptedClient(rows, script);
	const path = newAnswersPath();
	const result = await scoreOrchestrator(rows, ORCHESTRATOR_MODEL, JUDGE_MODEL, client, { answersFile: path });
	return { result, path };
}

const indexOf = (rows: LeadQuestion[], row: LeadQuestion): number => rows.findIndex((candidate) => candidate.id === row.id);

describe("scoreOrchestrator, the answers file", () => {
	it("writes one JSON line for each question, in the order of the questions, with the id, the answer, and the raw judge reply", async () => {
		const rows = leadQuestions(3);
		const answers = ["use the design branch", "approved", "option 2"];
		const scores = [0.9, 0.4, 1];
		const { path } = await scoreAndSave(rows, { answer: (row) => answers[indexOf(rows, row)], judge: (row) => judgeReply(scores[indexOf(rows, row)], `Note for ${row.id}.`) });
		expect(savedRows(path)).toEqual(rows.map((row, index) => ({ id: row.id, answer: answers[index], judgeReply: judgeReply(scores[index], `Note for ${row.id}.`) })));
	});

	it("saves the judge reply that was used when the first reply was not usable", async () => {
		const rows = leadQuestions(2);
		const { path } = await scoreAndSave(rows, { judge: (row, _answer, attempt) => (row.id === "q-002" && attempt === 1 ? "not json" : judgeReply(0.8, `Note for ${row.id}.`)) });
		expect(savedRows(path)[1]).toEqual({ id: "q-002", answer: "approved", judgeReply: judgeReply(0.8, "Note for q-002.") });
	});

	it("saves a null answer and a null judge reply for a row whose orchestrator call failed", async () => {
		const rows = leadQuestions(3);
		const { path } = await scoreAndSave(rows, {
			answer: (row) => {
				if (row.id === "q-002") throw new Error("model unavailable");
				return "approved";
			},
		});
		const saved = savedRows(path);
		expect(saved.map((row) => row.id)).toEqual(["q-001", "q-002", "q-003"]);
		expect(saved[1]).toEqual({ id: "q-002", answer: null, judgeReply: null });
	});

	it("keeps the row of a judge failure, with its answer", async () => {
		const rows = leadQuestions(2);
		const { path } = await scoreAndSave(rows, { judge: (row) => (row.id === "q-001" ? "never json" : judgeReply(0.5)) });
		const saved = savedRows(path);
		expect(saved.map((row) => row.id)).toEqual(["q-001", "q-002"]);
		expect(saved[0].answer).toBe("approved");
	});

	it("writes no file when no answers file is asked for", async () => {
		const scoreOrchestrator = await loadScore();
		const rows = leadQuestions(2);
		const { client } = scriptedClient(rows);
		const path = newAnswersPath();
		await scoreOrchestrator(rows, ORCHESTRATOR_MODEL, JUDGE_MODEL, client);
		expect(existsSync(path)).toBe(false);
	});
});

describe("recomputeScore, the same score from the saved answers", () => {
	it("gives the same per-question scores, mean, interval, and length correlation as the run that saved them", async () => {
		const rows = leadQuestions(8);
		const scores = [0.9, 0, 0.35, 1, 0.6, 0.2, 0.75, 0.5];
		const { result, path } = await scoreAndSave(rows, {
			answer: (row) => "a".repeat(5 + 7 * indexOf(rows, row) ** 2),
			judge: (row) => judgeReply(scores[indexOf(rows, row)], `Note for ${row.id}.`),
		});
		expect((await loadRecompute())(readText(path))).toEqual(result);
	});

	it("gives the same score for a run with a judge failure and an orchestrator failure, as 0 rows in the mean", async () => {
		const rows = leadQuestions(6);
		const { result, path } = await scoreAndSave(rows, {
			answer: (row) => {
				if (row.id === "q-004") throw new Error("model unavailable");
				return "a".repeat(3 + 11 * indexOf(rows, row));
			},
			judge: (row) => (row.id === "q-002" ? "never json" : judgeReply(0.8, `Note for ${row.id}.`)),
		});
		const again = (await loadRecompute())(readText(path));
		expect(again).toEqual(result);
		expect(again.perQuestion[1]).toMatchObject({ id: "q-002", score: 0 });
		expect(again.perQuestion[1].note).toMatch(/judge failed/i);
		expect(again.perQuestion[3]).toMatchObject({ id: "q-004", score: 0 });
		expect(again.perQuestion[3].note).toMatch(/orchestrator failed/i);
		expect(again.mean).toBeCloseTo((0.8 * 4) / 6, 10);
	});

	it("reads the scores from the judge replies of a hand-written file: mean 0.5 and the interval 0.247 to 0.753", async () => {
		const lines = [0.2, 0.4, 0.6, 0.8].map((score, index) => JSON.stringify({ id: `q-00${index + 1}`, answer: "yes", judgeReply: judgeReply(score, "n") }));
		const again = (await loadRecompute())(lines.join("\n") + "\n");
		expect(again.mean).toBeCloseTo(0.5, 10);
		expect(again.interval[0]).toBeCloseTo(0.246966, 5);
		expect(again.interval[1]).toBeCloseTo(0.753034, 5);
	});

	it("takes a judge reply in a code fence, and gives 0 for a reply with a score above 1", async () => {
		const lines = [
			JSON.stringify({ id: "q-001", answer: "yes", judgeReply: `\`\`\`json\n${judgeReply(0.9, "fenced")}\n\`\`\`` }),
			JSON.stringify({ id: "q-002", answer: "yes", judgeReply: judgeReply(1.5, "too high") }),
		];
		const again = (await loadRecompute())(lines.join("\n"));
		expect(again.perQuestion[0]).toEqual({ id: "q-001", score: 0.9, note: "fenced" });
		expect(again.perQuestion[1].score).toBe(0);
		expect(again.perQuestion[1].note).toMatch(/judge failed/i);
	});

	it("follows the saved file, not a model: it needs no client", async () => {
		const lines = [JSON.stringify({ id: "q-001", answer: "yes", judgeReply: judgeReply(0.3, "n") })];
		expect((await loadRecompute())(lines.join("\n")).mean).toBeCloseTo(0.3, 10);
	});

	it("throws for a file with no rows", async () => {
		const recompute = await loadRecompute();
		expect(() => recompute("")).toThrow();
		expect(() => recompute("\n\n")).toThrow();
	});

	it("throws for a line that is not JSON, and for a line with no id, without a copy of the line in the message", async () => {
		const recompute = await loadRecompute();
		const good = JSON.stringify({ id: "q-001", answer: "yes", judgeReply: judgeReply(0.5, "n") });
		const secret = "PRIVATE-LINE-TEXT";
		expect(() => recompute(`${good}\n${secret} not json\n`)).toThrow(/^(?!.*PRIVATE-)/s);
		expect(() => recompute(`${good}\n${JSON.stringify({ answer: secret, judgeReply: "x" })}\n`)).toThrow(/^(?!.*PRIVATE-)/s);
	});

	it("throws for two lines with the same id", async () => {
		const recompute = await loadRecompute();
		const line = JSON.stringify({ id: "q-001", answer: "yes", judgeReply: judgeReply(0.5, "n") });
		expect(() => recompute(`${line}\n${line}\n`)).toThrow();
	});
});

describe("node answer_quality_score.ts --answers", () => {
	const questionFile = (count: number): string => tempFile("team_lead_questions.jsonl", jsonl(leadQuestions(count)));

	it("writes the answers file, and the recomputed mean is the mean that the run printed", async () => {
		const out = newAnswersPath();
		const report = join(dirname(out), "score-report.md");
		const run = runWithFakeClient(SCORE_FILE, [questionFile(80), "--answers", out, "--report", report]);
		expect(run.status).toBe(0);
		const saved = savedRows(out);
		expect(saved).toHaveLength(80);
		expect(saved[0]).toEqual({ id: "q-001", answer: "approved", judgeReply: judgeReply(0.7, "Same decision.") });
		const again = (await loadRecompute())(readText(out));
		expect(run.stdout).toContain(`mean=${again.mean.toFixed(3)}`);
		expect(again.mean).toBeCloseTo(0.7, 10);
	});

	it("keeps answer text out of stdout and stderr", () => {
		const out = newAnswersPath();
		const run = runWithFakeClient(SCORE_FILE, [questionFile(80), "--answers", out, "--report", join(dirname(out), "score-report.md")]);
		expect(run.status).toBe(0);
		expect(run.stdout + run.stderr).not.toContain("approved");
		expect(run.stdout + run.stderr).not.toContain("PRIVATE-");
	});
});
