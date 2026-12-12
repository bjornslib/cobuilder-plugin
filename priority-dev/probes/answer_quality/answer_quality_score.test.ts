import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { exportOf, jsonl, JUDGE_PROMPT_FILE, leadQuestions, tempFile, type LeadQuestion } from "./test_support/lead_question_modules.ts";
import { type ClientCall, JUDGE_MODEL, judgeReply, ORCHESTRATOR_MODEL, scriptedClient, type ModelClient, type Script } from "./test_support/scripted_model_client.ts";

const SCORE_FILE = new URL("./answer_quality_score.ts", import.meta.url).pathname;
const MODULE = "../answer_quality_score.ts";

type Row = { id: string; score: number; note: string };
type OrchestratorScore = { perQuestion: Row[]; mean: number; interval: [number, number]; lengthCorrelation: number | null };
type ScoreOrchestrator = (questions: LeadQuestion[], model: string, judge: string, client: ModelClient) => Promise<OrchestratorScore>;
type RunInfo = { model: string; judge: string; promptPath: string };
type RenderScoreReport = (score: OrchestratorScore, run: RunInfo) => string;

const loadScoreOrchestrator = () => exportOf<ScoreOrchestrator>(MODULE, "scoreOrchestrator");
const loadRenderScoreReport = () => exportOf<RenderScoreReport>(MODULE, "renderScoreReport");

/** A script whose judge gives `scores[i]` to the i-th row, and whose orchestrator answers with `answers[i]` (default "approved"). */
function scoring(rows: LeadQuestion[], scores: number[], answers: string[] = []): Script {
	const index = (row: LeadQuestion): number => rows.findIndex((candidate) => candidate.id === row.id);
	return {
		answer: (row) => answers[index(row)] ?? "approved",
		judge: (row) => judgeReply(scores[index(row)], `Note for ${row.id}.`),
	};
}

async function score(rows: LeadQuestion[], script: Script): Promise<{ result: OrchestratorScore; calls: ClientCall[] }> {
	const scoreOrchestrator = await loadScoreOrchestrator();
	const { client, calls } = scriptedClient(rows, script);
	const result = await scoreOrchestrator(rows, ORCHESTRATOR_MODEL, JUDGE_MODEL, client);
	return { result, calls };
}

const judgePromptBody = (): string =>
	readFileSync(JUDGE_PROMPT_FILE, "utf8")
		.split("\n")
		.filter((line) => !/^judge_model:/.test(line))
		.join("\n")
		.trim();

describe("scoreOrchestrator, what the orchestrator model is asked", () => {
	it("asks the orchestrator model once for each question, with the question and the last response", async () => {
		const rows = leadQuestions(3);
		const { calls } = await score(rows, scoring(rows, [0.5, 0.5, 0.5]));
		const asked = calls.filter((call) => call.kind === "answer");
		expect(asked.map((call) => call.id).sort()).toEqual(["q-001", "q-002", "q-003"]);
		for (const call of asked) {
			const row = rows.find((candidate) => candidate.id === call.id) as LeadQuestion;
			expect(call.model).toBe(ORCHESTRATOR_MODEL);
			expect(call.prompt).toContain(row.question);
			expect(call.prompt).toContain(row.lastResponse);
		}
	});

	it("never shows the orchestrator model the reference, the origin, or the confirmation", async () => {
		const rows = leadQuestions(3);
		const { calls } = await score(rows, scoring(rows, [0.5, 0.5, 0.5]));
		const asked = calls.filter((call) => call.kind === "answer");
		expect(asked).toHaveLength(3);
		for (const call of asked) {
			const row = rows.find((candidate) => candidate.id === call.id) as LeadQuestion;
			expect(call.prompt).not.toContain(row.reference);
			expect(call.prompt).not.toContain(row.sessionFile);
			expect(call.prompt).not.toContain(row.leafId);
			expect(call.prompt).not.toContain(row.confirmedBy);
		}
	});

	it("never shows the orchestrator model the judge prompt", async () => {
		const rows = leadQuestions(2);
		const { calls } = await score(rows, scoring(rows, [0.5, 0.5]));
		const body = judgePromptBody();
		expect(body.length).toBeGreaterThan(0);
		for (const call of calls.filter((entry) => entry.kind === "answer")) expect(call.prompt).not.toContain(body);
	});
});

describe("scoreOrchestrator, what the judge is asked", () => {
	it("asks the judge model once for each answer, with the judge prompt, the last response, the reference, and the answer, in that order", async () => {
		const rows = leadQuestions(3);
		const answers = ["use the design branch", "approved", "option 2"];
		const { calls } = await score(rows, scoring(rows, [0.9, 0.8, 0.7], answers));
		const judged = calls.filter((call) => call.kind === "judge");
		expect(judged.map((call) => call.id).sort()).toEqual(["q-001", "q-002", "q-003"]);
		const body = judgePromptBody();
		for (const call of judged) {
			const index = rows.findIndex((candidate) => candidate.id === call.id);
			const row = rows[index];
			expect(call.model).toBe(JUDGE_MODEL);
			expect(call.prompt).toContain(body);
			const positions = [call.prompt.indexOf(row.lastResponse), call.prompt.indexOf(row.reference), call.prompt.lastIndexOf(answers[index])];
			expect(positions.every((position) => position >= 0)).toBe(true);
			expect([...positions].sort((a, b) => a - b)).toEqual(positions);
		}
	});

	it("labels the three texts LAST RESPONSE, REFERENCE, and ANSWER, each on its own line, with the answer last", async () => {
		const rows = leadQuestions(1);
		const { calls } = await score(rows, scoring(rows, [0.5], ["option 3"]));
		const prompt = calls.find((call) => call.kind === "judge")?.prompt ?? "";
		for (const label of ["LAST RESPONSE", "REFERENCE", "ANSWER"]) expect(prompt).toMatch(new RegExp(`^${label}:?[ \\t]*$`, "m"));
		expect(prompt.trimEnd().endsWith("option 3")).toBe(true);
	});

	it("does not show the judge the origin or the confirmation of the row", async () => {
		const rows = leadQuestions(1);
		const { calls } = await score(rows, scoring(rows, [0.5]));
		const judged = calls.find((call) => call.kind === "judge");
		expect(judged?.prompt).not.toContain(rows[0].confirmedBy);
		expect(judged?.prompt).not.toContain(rows[0].sessionFile);
	});
});

describe("scoreOrchestrator, the per-question scores", () => {
	it("returns one entry for each question, in the order of the questions, with the judge's score and note", async () => {
		const rows = leadQuestions(4);
		const { result } = await score(rows, scoring(rows, [0.9, 0, 1, 0.35]));
		expect(result.perQuestion).toEqual([
			{ id: "q-001", score: 0.9, note: "Note for q-001." },
			{ id: "q-002", score: 0, note: "Note for q-002." },
			{ id: "q-003", score: 1, note: "Note for q-003." },
			{ id: "q-004", score: 0.35, note: "Note for q-004." },
		]);
	});

	it("is the same for the same inputs", async () => {
		const rows = leadQuestions(5);
		const script = scoring(rows, [0.2, 0.4, 0.6, 0.8, 1]);
		const first = (await score(rows, script)).result;
		const second = (await score(rows, script)).result;
		expect(second).toEqual(first);
	});

	it("rejects an empty question list, and asks no model", async () => {
		const scoreOrchestrator = await loadScoreOrchestrator();
		const { client, calls } = scriptedClient([]);
		await expect(scoreOrchestrator([], ORCHESTRATOR_MODEL, JUDGE_MODEL, client)).rejects.toThrow();
		expect(calls).toHaveLength(0);
	});
});

describe("scoreOrchestrator, the mean and the 95% interval (normal approximation, sample standard deviation, clamped to 0..1)", () => {
	it("gives the arithmetic mean of the scores", async () => {
		const rows = leadQuestions(4);
		const { result } = await score(rows, scoring(rows, [0.2, 0.4, 0.6, 0.8]));
		expect(result.mean).toBeCloseTo(0.5, 10);
	});

	it("gives mean ± 1.96 × s / √n, with s the sample standard deviation (n − 1)", async () => {
		const rows = leadQuestions(4);
		const { result } = await score(rows, scoring(rows, [0.2, 0.4, 0.6, 0.8]));
		// s = sqrt(0.2 / 3) = 0.258199; se = s / 2 = 0.129099; half width = 0.253034
		expect(result.interval[0]).toBeCloseTo(0.246966, 5);
		expect(result.interval[1]).toBeCloseTo(0.753034, 5);
	});

	it("gives a zero-width interval when every score is the same", async () => {
		const rows = leadQuestions(5);
		const { result } = await score(rows, scoring(rows, [0.6, 0.6, 0.6, 0.6, 0.6]));
		expect(result.mean).toBeCloseTo(0.6, 10);
		expect(result.interval[0]).toBeCloseTo(0.6, 10);
		expect(result.interval[1]).toBeCloseTo(0.6, 10);
	});

	it("clamps the upper end at 1 and the lower end at 0", async () => {
		const rows = leadQuestions(10);
		const high = (await score(rows, scoring(rows, [0, 1, 1, 1, 1, 1, 1, 1, 1, 1]))).result;
		expect(high.mean).toBeCloseTo(0.9, 10);
		expect(high.interval[1]).toBe(1);
		expect(high.interval[0]).toBeGreaterThan(0.6);
		const low = (await score(rows, scoring(rows, [1, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).result;
		expect(low.interval[0]).toBe(0);
		expect(low.interval[1]).toBeLessThan(0.4);
	});

	it("gives the interval [mean, mean] for one question", async () => {
		const rows = leadQuestions(1);
		const { result } = await score(rows, scoring(rows, [0.7]));
		expect(result.mean).toBeCloseTo(0.7, 10);
		expect(result.interval).toEqual([0.7, 0.7]);
	});

	it("holds the mean inside the interval", async () => {
		const rows = leadQuestions(9);
		const { result } = await score(rows, scoring(rows, [0.1, 0.9, 0.5, 0.3, 0.7, 1, 0, 0.6, 0.4]));
		expect(result.interval[0]).toBeLessThanOrEqual(result.mean);
		expect(result.interval[1]).toBeGreaterThanOrEqual(result.mean);
	});
});

describe("scoreOrchestrator, a judge reply that is not usable", () => {
	const bad: [string, string][] = [
		["text that is not JSON", "I think this answer is good."],
		["a score above 1", JSON.stringify({ score: 1.5, note: "n" })],
		["a negative score", JSON.stringify({ score: -0.1, note: "n" })],
		["a score that is a string", JSON.stringify({ score: "0.5", note: "n" })],
		["no note", JSON.stringify({ score: 0.5 })],
		["a JSON array", "[0.5]"],
	];

	it.each(bad)("asks the judge again once after %s, and uses the second reply", async (_label, reply) => {
		const rows = leadQuestions(3);
		const { result, calls } = await score(rows, {
			judge: (row, _answer, attempt) => (row.id === "q-002" && attempt === 1 ? reply : judgeReply(0.8, `Note for ${row.id}.`)),
		});
		expect(result.perQuestion.find((entry) => entry.id === "q-002")).toEqual({ id: "q-002", score: 0.8, note: "Note for q-002." });
		expect(calls.filter((call) => call.kind === "judge" && call.id === "q-002")).toHaveLength(2);
		expect(calls.filter((call) => call.kind === "judge" && call.id === "q-001")).toHaveLength(1);
	});

	it("asks the retry with the same prompt as the first try", async () => {
		const rows = leadQuestions(1);
		const { calls } = await score(rows, { judge: (_row, _answer, attempt) => (attempt === 1 ? "no" : judgeReply(0.4)) });
		const judged = calls.filter((call) => call.kind === "judge");
		expect(judged).toHaveLength(2);
		expect(judged[1].prompt).toBe(judged[0].prompt);
	});

	it("accepts the scores 0 and 1 as they are", async () => {
		const rows = leadQuestions(2);
		const { result, calls } = await score(rows, scoring(rows, [0, 1]));
		expect(result.perQuestion.map((entry) => entry.score)).toEqual([0, 1]);
		expect(calls.filter((call) => call.kind === "judge")).toHaveLength(2);
	});

	it("records a failure after the second bad reply: the row stays, scores 0, and its note says the judge failed", async () => {
		const rows = leadQuestions(4);
		const { result, calls } = await score(rows, {
			judge: (row) => (row.id === "q-003" ? "not json at all" : judgeReply(0.8, `Note for ${row.id}.`)),
		});
		expect(result.perQuestion.map((entry) => entry.id)).toEqual(["q-001", "q-002", "q-003", "q-004"]);
		const failed = result.perQuestion[2];
		expect(failed.score).toBe(0);
		expect(failed.note).toMatch(/judge failed/i);
		expect(calls.filter((call) => call.kind === "judge" && call.id === "q-003")).toHaveLength(2);
	});

	it("counts a recorded failure as a 0 in the mean", async () => {
		const rows = leadQuestions(4);
		const { result } = await score(rows, {
			judge: (row) => (row.id === "q-004" ? "nope" : judgeReply(0.8)),
		});
		expect(result.mean).toBeCloseTo(0.6, 10);
	});

	it("keeps the raw judge reply out of the note of a recorded failure", async () => {
		const rows = leadQuestions(1);
		const { result } = await score(rows, { judge: () => "PRIVATE-JUDGE-REPLY that is not JSON" });
		expect(result.perQuestion[0].note).not.toContain("PRIVATE-");
	});

	it("records a failure, and keeps the row, when the orchestrator model call throws", async () => {
		const rows = leadQuestions(3);
		const { result, calls } = await score(rows, {
			answer: (row) => {
				if (row.id === "q-002") throw new Error("model unavailable");
				return "approved";
			},
			judge: () => judgeReply(0.9),
		});
		expect(result.perQuestion.map((entry) => entry.id)).toEqual(["q-001", "q-002", "q-003"]);
		expect(result.perQuestion[1].score).toBe(0);
		expect(result.perQuestion[1].note).toMatch(/orchestrator failed/i);
		expect(calls.filter((call) => call.kind === "judge" && call.id === "q-002")).toHaveLength(0);
		expect(result.mean).toBeCloseTo(0.6, 10);
	});
});

describe("scoreOrchestrator, the length check (Pearson r of answer characters and score)", () => {
	const lengths = (...sizes: number[]): string[] => sizes.map((size) => "a".repeat(size));

	it("is 1 when longer answers always score higher", async () => {
		const rows = leadQuestions(4);
		const { result } = await score(rows, scoring(rows, [0.1, 0.2, 0.3, 0.4], lengths(10, 20, 30, 40)));
		expect(result.lengthCorrelation).toBeCloseTo(1, 10);
	});

	it("is −1 when longer answers always score lower", async () => {
		const rows = leadQuestions(4);
		const { result } = await score(rows, scoring(rows, [0.4, 0.3, 0.2, 0.1], lengths(10, 20, 30, 40)));
		expect(result.lengthCorrelation).toBeCloseTo(-1, 10);
	});

	it("is null when every answer has the same length", async () => {
		const rows = leadQuestions(4);
		const { result } = await score(rows, scoring(rows, [0.1, 0.5, 0.3, 0.9], lengths(7, 7, 7, 7)));
		expect(result.lengthCorrelation).toBeNull();
	});

	it("is null when every score is the same", async () => {
		const rows = leadQuestions(4);
		const { result } = await score(rows, scoring(rows, [0.5, 0.5, 0.5, 0.5], lengths(5, 10, 15, 20)));
		expect(result.lengthCorrelation).toBeNull();
	});

	it("leaves a recorded failure out of the correlation", async () => {
		const rows = leadQuestions(5);
		const { result } = await score(rows, {
			answer: (row) => "a".repeat(row.id === "q-005" ? 100 : Number(row.id.slice(2)) * 10),
			judge: (row) => (row.id === "q-005" ? "broken" : judgeReply(Number(row.id.slice(2)) / 10)),
		});
		expect(result.lengthCorrelation).toBeCloseTo(1, 10);
	});
});

describe("renderScoreReport, the text of score-report.md", () => {
	const rows = (...entries: [string, number, string][]): Row[] => entries.map(([id, value, note]) => ({ id, score: value, note }));

	const result = (mean: number, over: Partial<OrchestratorScore> = {}): OrchestratorScore => ({
		perQuestion: rows(["q-001", 0.9, "Same decision; the branch limit is missing."], ["q-002", 0.25, "Different option chosen."]),
		mean,
		interval: [mean - 0.05, mean + 0.05],
		lengthCorrelation: 0.12,
		...over,
	});

	const run: RunInfo = { model: ORCHESTRATOR_MODEL, judge: JUDGE_MODEL, promptPath: "probes/answer_quality/judge-prompt.md" };
	const render = async (value: OrchestratorScore, info: RunInfo = run): Promise<string> => (await loadRenderScoreReport())(value, info);
	const lineWith = (text: string, needle: string | RegExp): string =>
		text.split("\n").find((line) => (typeof needle === "string" ? line.includes(needle) : needle.test(line))) ?? "";

	it("names the orchestrator model, the judge model, and the path of the judge prompt", async () => {
		const text = await render(result(0.7));
		expect(text).toContain(ORCHESTRATOR_MODEL);
		expect(text).toContain(JUDGE_MODEL);
		expect(text).toContain("probes/answer_quality/judge-prompt.md");
	});

	it("gives the number of questions", async () => {
		const text = await render(result(0.7));
		expect(text).toMatch(/\bn\s*[:=]\s*2\b/i);
	});

	it("gives the mean and the interval ends with three decimals", async () => {
		const text = await render(result(0.7, { interval: [0.6123, 0.7876] }));
		expect(lineWith(text, "0.700")).not.toBe("");
		const intervalLine = lineWith(text, "0.612");
		expect(intervalLine).toContain("0.788");
		expect(intervalLine).toMatch(/95\s?%/);
	});

	it("says the score reaches 0.60 and does not name abort gate 2, when the mean is above 0.60", async () => {
		const text = await render(result(0.72));
		expect(text).toMatch(/reaches 0\.60/i);
		expect(text).not.toMatch(/does not reach/i);
		expect(text).not.toMatch(/abort gate 2/i);
	});

	it("says the score reaches 0.60 when the mean is exactly 0.60", async () => {
		const text = await render(result(0.6));
		expect(text).toMatch(/reaches 0\.60/i);
		expect(text).not.toMatch(/does not reach/i);
		expect(text).not.toMatch(/abort gate 2/i);
	});

	it("says the score does not reach 0.60 and names abort gate 2, when the mean is under 0.60", async () => {
		const text = await render(result(0.42));
		expect(text).toMatch(/does not reach 0\.60/i);
		expect(text).toMatch(/abort gate 2/i);
	});

	it("compares the true mean, not the rounded one, with 0.60: 0.599 does not reach", async () => {
		const text = await render(result(0.599, { interval: [0.55, 0.65] }));
		expect(lineWith(text, "0.599")).not.toBe("");
		expect(text).toMatch(/does not reach 0\.60/i);
		expect(text).toMatch(/abort gate 2/i);
	});

	it("lists every question with its id, its score, and the judge's note", async () => {
		const text = await render(result(0.7));
		const first = lineWith(text, "q-001");
		const second = lineWith(text, "q-002");
		expect(first).toMatch(/0\.9/);
		expect(first).toContain("Same decision; the branch limit is missing.");
		expect(second).toMatch(/0\.25/);
		expect(second).toContain("Different option chosen.");
	});

	it("lists a recorded failure like any other question", async () => {
		const text = await render(result(0.45, { perQuestion: rows(["q-001", 0.9, "Same decision."], ["q-002", 0, "Judge failed: no usable reply after 2 tries."]) }));
		const failed = lineWith(text, "q-002");
		expect(failed).toMatch(/judge failed/i);
	});

	it("states the length check with the correlation to two decimals", async () => {
		const text = await render(result(0.7, { lengthCorrelation: 0.1234 }));
		const line = lineWith(text, /length/i);
		expect(line).toContain("0.12");
	});

	it("states the length check as n/a when the correlation is not defined", async () => {
		const text = await render(result(0.7, { lengthCorrelation: null }));
		expect(lineWith(text, /length/i)).toMatch(/n\/a/i);
	});

	it("holds no answer text, question text, or reference text", async () => {
		const text = await render(result(0.7));
		expect(text).not.toContain("PRIVATE-");
		expect(text).not.toContain("approved");
	});
});

describe("node answer_quality_score.ts, the run that writes score-report.md", () => {
	const FAKE_CLIENT = `
export function modelClient() {
	return {
		async complete(model, prompt) {
			if (prompt.includes("LAST RESPONSE")) return JSON.stringify({ score: Number(process.env.FAKE_SCORE ?? "0.7"), note: "Same decision." });
			return "approved";
		},
	};
}
`;

	function runScore(args: string[], env: Record<string, string> = {}) {
		const client = tempFile("fake_client.mjs", FAKE_CLIENT);
		const result = spawnSync(process.execPath, [SCORE_FILE, ...args], {
			encoding: "utf8",
			env: { ...process.env, ANSWER_QUALITY_CLIENT_MODULE: client, ...env },
		});
		return { status: result.status, stdout: result.stdout, stderr: result.stderr };
	}

	const reportPath = (): string => join(dirname(tempFile("keep.txt", "")), "score-report.md");
	const questionFile = (count: number): string => tempFile("team_lead_questions.jsonl", jsonl(leadQuestions(count)));
	const read = (path: string): string => (existsSync(path) ? readFileSync(path, "utf8") : "");
	const judgeModelOfPrompt = (): string => /^judge_model:\s*(\S+)/m.exec(readFileSync(JUDGE_PROMPT_FILE, "utf8"))?.[1] ?? "";

	it("writes the report at --report, exits 0, and says the score reaches 0.60 for a judge that scores 0.7", () => {
		const out = reportPath();
		const run = runScore([questionFile(80), "--model", "orch/model-a", "--judge", "judge/model-b", "--report", out]);
		expect(run.status).toBe(0);
		const text = read(out);
		expect(text).toContain("orch/model-a");
		expect(text).toContain("judge/model-b");
		expect(text).toContain("judge-prompt.md");
		expect(text).toMatch(/\bn\s*[:=]\s*80\b/i);
		expect(text).toContain("0.700");
		expect(text).toMatch(/reaches 0\.60/i);
		expect(text).not.toMatch(/abort gate 2/i);
		expect(text.split("\n").filter((line) => line.includes("q-0")).length).toBeGreaterThanOrEqual(80);
	});

	it("names abort gate 2 in the report for a judge that scores 0.3, and still exits 0", () => {
		const out = reportPath();
		const run = runScore([questionFile(80), "--report", out], { FAKE_SCORE: "0.3" });
		expect(run.status).toBe(0);
		const text = read(out);
		expect(text).toMatch(/does not reach 0\.60/i);
		expect(text).toMatch(/abort gate 2/i);
	});

	it("takes the judge model from the judge_model line of judge-prompt.md, and the orchestrator model ollama/deepseek-v4-pro:0813, by default", () => {
		const out = reportPath();
		const run = runScore([questionFile(80), "--report", out]);
		expect(run.status).toBe(0);
		const text = read(out);
		expect(judgeModelOfPrompt()).not.toBe("");
		expect(text).toContain(judgeModelOfPrompt());
		expect(text).toContain("ollama/deepseek-v4-pro:0813");
	});

	it("exits 1, prints the question-set check as JSON with ok false, and writes no report when the question set fails its check", () => {
		const out = reportPath();
		const run = runScore([questionFile(79), "--report", out]);
		expect(run.status).toBe(1);
		expect(JSON.parse(run.stdout || "null")).toMatchObject({ count: 79, ok: false });
		expect(run.stdout + run.stderr).not.toContain("PRIVATE-");
		expect(existsSync(out)).toBe(false);
	});

	it("prints no question, response, or reference text, and the report holds none", () => {
		const out = reportPath();
		const run = runScore([questionFile(80), "--report", out]);
		expect(run.status).toBe(0);
		expect(run.stdout + run.stderr + read(out)).not.toContain("PRIVATE-");
	});

	it("exits 2 when no question file is given", () => {
		const run = runScore([]);
		expect(run.status).toBe(2);
		expect(run.stdout).toBe("");
	});

	it("exits 2 when the question file does not exist", () => {
		const run = runScore(["/nonexistent/priority-dev/team_lead_questions.jsonl"]);
		expect(run.status).toBe(2);
	});
});
