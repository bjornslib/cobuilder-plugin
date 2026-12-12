// The orchestrator answer score: the orchestrator model answers each team-lead question, and a judge model scores the answer against the engineer's reference.
// Run: `node answer_quality_score.ts <team_lead_questions.jsonl> [--model <m>] [--judge <m>] [--report <file>]`.
// Exit 0 when the report is written, 1 when the question set fails its check (nothing is written), 2 when there is no file to read.
// Env: OLLAMA_API_KEY for the Ollama client. ANSWER_QUALITY_CLIENT_MODULE names a module that exports modelClient(), used instead of Ollama (tests).
// Output: row ids, scores, and judge notes only. The question, response, reference, and answer text stay out of stdout, stderr, and the report.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { modelClient as ollamaClient, type ModelClient } from "./ollama_client.ts";
import { renderScoreReport } from "./score_report.ts";
import { checkQuestionSet, parseQuestionSet, type LeadQuestion } from "./team_lead_question.ts";

export { renderScoreReport } from "./score_report.ts";

export type QuestionScore = { id: string; score: number; note: string };
export type OrchestratorScore = {
	perQuestion: QuestionScore[];
	mean: number;
	/** 95% normal-approximation interval, clamped to 0..1. */
	interval: [number, number];
	/** Pearson r of answer characters and score over the rows that were not recorded failures. Null when it is not defined. */
	lengthCorrelation: number | null;
};

const JUDGE_PROMPT_FILE = new URL("./judge-prompt.md", import.meta.url);
const REPORT_PROMPT_PATH = "probes/answer_quality/judge-prompt.md";
const DEFAULT_MODEL = "ollama/deepseek-v4-pro:0813";
const CONCURRENCY = 4;
const JUDGE_TRIES = 2;
const Z_95 = 1.96;

/** The judge prompt without its `judge_model:` line. */
const judgePromptBody = (): string =>
	readFileSync(JUDGE_PROMPT_FILE, "utf8")
		.split("\n")
		.filter((line) => !/^judge_model:/.test(line))
		.join("\n")
		.trim();

/** The orchestrator sees the question and the whole last response, and nothing else of the row. */
const orchestratorPrompt = (row: LeadQuestion): string =>
	[
		"You are the orchestrator for an engineer. A team lead, an agent that runs a coding team, has stopped and waits for the engineer.",
		"Write the reply that the engineer would send to the team lead. Make the decision when the team lead asks for one. Give the reply text only.",
		"",
		"QUESTION TO THE ENGINEER:",
		row.question,
		"",
		"TEAM LEAD RESPONSE:",
		row.lastResponse,
	].join("\n");

const judgePrompt = (body: string, row: LeadQuestion, answer: string): string =>
	[body, "", "LAST RESPONSE:", row.lastResponse, "", "REFERENCE:", row.reference, "", "ANSWER:", answer.trim()].join("\n");

/** A judge reply is one JSON object with a score from 0 to 1 and a note. A code fence around it is allowed. Anything else is null. */
function parseJudgeReply(reply: string): { score: number; note: string } | null {
	let value: unknown;
	try {
		value = JSON.parse(reply.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
	} catch {
		return null;
	}
	if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
	const { score, note } = value as Record<string, unknown>;
	if (typeof score !== "number" || !(score >= 0 && score <= 1) || typeof note !== "string") return null;
	return { score, note };
}

type RowResult = { entry: QuestionScore; answerLength: number | null };

const failure = (id: string, note: string): RowResult => ({ entry: { id, score: 0, note }, answerLength: null });

async function scoreRow(row: LeadQuestion, model: string, judge: string, client: ModelClient, body: string): Promise<RowResult> {
	let answer: string;
	try {
		answer = await client.complete(model, orchestratorPrompt(row));
	} catch {
		return failure(row.id, "Orchestrator failed: the model call gave no reply.");
	}
	const prompt = judgePrompt(body, row, answer);
	for (let attempt = 1; attempt <= JUDGE_TRIES; attempt += 1) {
		const parsed = await client.complete(judge, prompt).then(parseJudgeReply, () => null);
		if (parsed !== null) return { entry: { id: row.id, ...parsed }, answerLength: answer.length };
	}
	return failure(row.id, `Judge failed: no usable reply after ${JUDGE_TRIES} tries.`);
}

/** Pearson r, or null when either series has no spread or fewer than 2 points. */
function pearson(xs: number[], ys: number[]): number | null {
	const n = xs.length;
	if (n < 2) return null;
	const meanX = xs.reduce((sum, x) => sum + x, 0) / n;
	const meanY = ys.reduce((sum, y) => sum + y, 0) / n;
	let covariance = 0;
	let varianceX = 0;
	let varianceY = 0;
	for (let i = 0; i < n; i += 1) {
		covariance += (xs[i] - meanX) * (ys[i] - meanY);
		varianceX += (xs[i] - meanX) ** 2;
		varianceY += (ys[i] - meanY) ** 2;
	}
	if (varianceX === 0 || varianceY === 0) return null;
	return covariance / Math.sqrt(varianceX * varianceY);
}

function meanAndInterval(scores: number[]): { mean: number; interval: [number, number] } {
	const n = scores.length;
	const mean = scores.reduce((sum, value) => sum + value, 0) / n;
	if (n === 1) return { mean, interval: [mean, mean] };
	const sampleVariance = scores.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (n - 1);
	const half = (Z_95 * Math.sqrt(sampleVariance)) / Math.sqrt(n);
	return { mean, interval: [Math.max(0, mean - half), Math.min(1, mean + half)] };
}

/** Ask the orchestrator model for a reply to each question, and the judge model for a score of each reply. A call that fails twice (the judge) or once (the orchestrator) is a recorded 0. */
export async function scoreOrchestrator(questions: LeadQuestion[], model: string, judge: string, client: ModelClient = ollamaClient()): Promise<OrchestratorScore> {
	if (questions.length === 0) throw new Error("no questions to score");
	const body = judgePromptBody();
	const results: RowResult[] = new Array(questions.length);
	let next = 0;
	const worker = async (): Promise<void> => {
		for (let index = next++; index < questions.length; index = next++) results[index] = await scoreRow(questions[index], model, judge, client, body);
	};
	await Promise.all(Array.from({ length: Math.min(CONCURRENCY, questions.length) }, worker));
	const perQuestion = results.map((result) => result.entry);
	const answered = results.filter((result) => result.answerLength !== null);
	return {
		perQuestion,
		...meanAndInterval(perQuestion.map((entry) => entry.score)),
		lengthCorrelation: pearson(
			answered.map((result) => result.answerLength as number),
			answered.map((result) => result.entry.score),
		),
	};
}

function option(args: string[], flag: string): string | undefined {
	const at = args.indexOf(flag);
	return at >= 0 ? args[at + 1] : undefined;
}

async function main(args: string[]): Promise<number> {
	const file = args.find((arg, index) => !arg.startsWith("--") && !(index > 0 && args[index - 1].startsWith("--")));
	if (file === undefined || !existsSync(file)) {
		process.stderr.write("usage: node answer_quality_score.ts <team_lead_questions.jsonl> [--model <m>] [--judge <m>] [--report <file>]\n");
		return 2;
	}
	const { rows, badLines } = parseQuestionSet(readFileSync(file, "utf8"));
	const check = checkQuestionSet(rows);
	const ok = check.ok && badLines.length === 0;
	if (!ok) {
		process.stdout.write(`${JSON.stringify({ ...check, ok, badLines })}\n`);
		return 1;
	}
	const model = option(args, "--model") ?? DEFAULT_MODEL;
	const judge = option(args, "--judge") ?? /^judge_model:\s*(\S+)/m.exec(readFileSync(JUDGE_PROMPT_FILE, "utf8"))?.[1] ?? "";
	const reportFile = option(args, "--report") ?? join(dirname(new URL(import.meta.url).pathname), "score-report.md");
	const clientModule = process.env.ANSWER_QUALITY_CLIENT_MODULE;
	// The module is chosen at run time by the env var, so a static import cannot name it.
	const offline: { modelClient(): ModelClient } | undefined = clientModule === undefined ? undefined : await import(pathToFileURL(clientModule).href);
	const client: ModelClient = offline === undefined ? ollamaClient() : offline.modelClient();
	const started = Date.now();
	const score = await scoreOrchestrator(rows, model, judge, client);
	writeFileSync(reportFile, renderScoreReport(score, { model, judge, promptPath: REPORT_PROMPT_PATH }));
	const failures = score.perQuestion.filter((entry) => /^(Judge|Orchestrator) failed/.test(entry.note)).length;
	const seconds = ((Date.now() - started) / 1000).toFixed(0);
	process.stdout.write(`n=${score.perQuestion.length} mean=${score.mean.toFixed(3)} interval=${score.interval[0].toFixed(3)}..${score.interval[1].toFixed(3)} failures=${failures} seconds=${seconds} report=${reportFile}\n`);
	return 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
