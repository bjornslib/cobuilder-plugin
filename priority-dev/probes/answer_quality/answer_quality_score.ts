// The orchestrator answer score: the orchestrator model answers each team-lead question, and a judge model scores the answer against the engineer's reference.
// Run: `node answer_quality_score.ts <team_lead_questions.jsonl> [--model <m>] [--judge <m>] [--report <file>] [--answers <file>]`.
// `--answers` saves each row's answer and judge reply as JSON lines, which `orchestrator_tuning/saved_answers.ts` scores again with no model call.
// Exit 0 when the report is written, 1 when the question set fails its check (nothing is written), 2 when there is no file to read.
// Env: OLLAMA_API_KEY for the Ollama client. ANSWER_QUALITY_CLIENT_MODULE names a module that exports modelClient(), used instead of Ollama (tests).
// Output: row ids, scores, and judge notes only (the answers file holds the answers, so it belongs in a Git-ignored folder). The question, response, reference, and answer text stay out of stdout, stderr, and the report.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { modelClient as ollamaClient, type ModelClient } from "./ollama_client.ts";
import { renderScoreReport } from "./score_report.ts";
import { checkQuestionSet, parseQuestionSet, type LeadQuestion } from "./team_lead_question.ts";

export { renderScoreReport } from "./score_report.ts";

export type QuestionScore = { id: string; score: number; note: string };
/** One row after its two model calls. A null answer is an orchestrator failure. A null judge reply with an answer is a judge failure. */
export type RowResult = { entry: QuestionScore; answer: string | null; judgeReply: string | null; extra?: Record<string, unknown> };
/** The reply of the orchestrator for one row, and the fields that the answers file saves beside it. */
export type Answered = { answer: string; extra?: Record<string, unknown> };
export type AnswerFunction = (row: LeadQuestion, model: string, client: ModelClient) => Promise<Answered>;
export type OrchestratorScore = {
	perQuestion: QuestionScore[];
	mean: number;
	/** 95% normal-approximation interval, clamped to 0..1. */
	interval: [number, number];
	/** Pearson r of answer characters and score over the rows that were not recorded failures. Null when it is not defined. */
	lengthCorrelation: number | null;
};

const JUDGE_PROMPT_FILE = new URL("./judge-prompt.md", import.meta.url);
export const REPORT_PROMPT_PATH = "probes/answer_quality/judge-prompt.md";
export const DEFAULT_MODEL = "ollama/deepseek-v4-pro:0813";
const CONCURRENCY = 4;
export const JUDGE_TRIES = 2;
const Z_95 = 1.96;

/** The judge prompt without its `judge_model:` line. */
const judgePromptBody = (): string =>
	readFileSync(JUDGE_PROMPT_FILE, "utf8")
		.split("\n")
		.filter((line) => !/^judge_model:/.test(line))
		.join("\n")
		.trim();

/** The orchestrator sees the question and the whole last response, and nothing else of the row. */
export const ORCHESTRATOR_TASK = [
	"You are the orchestrator for an engineer. A team lead, an agent that runs a coding team, has stopped and waits for the engineer.",
	"Write the reply that the engineer would send to the team lead. Make the decision when the team lead asks for one. Give the reply text only.",
];

export const orchestratorPrompt = (row: LeadQuestion): string =>
	[
		...ORCHESTRATOR_TASK,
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
export function parseJudgeReply(reply: string): { score: number; note: string } | null {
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

export const failure = (id: string, note: string, answer: string | null = null): RowResult => ({ entry: { id, score: 0, note }, answer, judgeReply: null });

export const ORCHESTRATOR_FAILED = "Orchestrator failed: the model call gave no reply.";
export const JUDGE_FAILED = `Judge failed: no usable reply after ${JUDGE_TRIES} tries.`;

async function scoreRow(row: LeadQuestion, model: string, judge: string, client: ModelClient, body: string, ask: (row: LeadQuestion) => Promise<Answered>): Promise<RowResult> {
	let answered: Answered;
	try {
		answered = await ask(row);
	} catch {
		return failure(row.id, ORCHESTRATOR_FAILED);
	}
	const { answer, extra } = answered;
	const withExtra = (result: RowResult): RowResult => (extra === undefined ? result : { ...result, extra });
	const judged = judgePrompt(body, row, answer);
	for (let attempt = 1; attempt <= JUDGE_TRIES; attempt += 1) {
		const reply = await client.complete(judge, judged).catch(() => "");
		const parsed = parseJudgeReply(reply);
		if (parsed !== null) return withExtra({ entry: { id: row.id, ...parsed }, answer, judgeReply: reply });
	}
	return withExtra(failure(row.id, JUDGE_FAILED, answer));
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

/** The mean, interval, and length correlation of rows that two model calls gave, or that a saved answers file holds. */
export function summarize(results: RowResult[]): OrchestratorScore {
	const perQuestion = results.map((result) => result.entry);
	const judged = results.filter((result) => result.answer !== null && result.judgeReply !== null);
	return {
		perQuestion,
		...meanAndInterval(perQuestion.map((entry) => entry.score)),
		lengthCorrelation: pearson(
			judged.map((result) => (result.answer as string).length),
			judged.map((result) => result.entry.score),
		),
	};
}

export type ScoreOptions = {
	/** The orchestrator prompt of a row. Default: `orchestratorPrompt`. The judge prompt never changes. */
	prompt?: (row: LeadQuestion) => string;
	/** The answer of a row, instead of one orchestrator call with `prompt`. A rejection is an orchestrator failure. */
	answer?: AnswerFunction;
	/** A file that gets one JSON line for each row: the id, the answer, and the judge reply that gave the score, then the extra fields of `answer`. */
	answersFile?: string;
};

/** Ask the orchestrator model for a reply to each question, and the judge model for a score of each reply. A call that fails twice (the judge) or once (the orchestrator) is a recorded 0. */
export async function scoreOrchestrator(questions: LeadQuestion[], model: string, judge: string, client: ModelClient = ollamaClient(), options: ScoreOptions = {}): Promise<OrchestratorScore> {
	if (questions.length === 0) throw new Error("no questions to score");
	const body = judgePromptBody();
	const results: RowResult[] = new Array(questions.length);
	const prompt = options.prompt ?? orchestratorPrompt;
	const answer = options.answer;
	const ask = answer === undefined ? async (row: LeadQuestion): Promise<Answered> => ({ answer: await client.complete(model, prompt(row)) }) : (row: LeadQuestion) => answer(row, model, client);
	let next = 0;
	const worker = async (): Promise<void> => {
		for (let index = next++; index < questions.length; index = next++) results[index] = await scoreRow(questions[index], model, judge, client, body, ask);
	};
	await Promise.all(Array.from({ length: Math.min(CONCURRENCY, questions.length) }, worker));
	if (options.answersFile !== undefined) writeFileSync(options.answersFile, results.map(({ entry, answer, judgeReply, extra }) => `${JSON.stringify({ id: entry.id, answer, judgeReply, ...extra })}\n`).join(""));
	return summarize(results);
}

/** The judge model that judge-prompt.md names. */
export const defaultJudge = (): string => /^judge_model:\s*(\S+)/m.exec(readFileSync(JUDGE_PROMPT_FILE, "utf8"))?.[1] ?? "";

/** The Ollama client, or the client of the module that ANSWER_QUALITY_CLIENT_MODULE names. */
export async function clientFromEnvironment(): Promise<ModelClient> {
	const clientModule = process.env.ANSWER_QUALITY_CLIENT_MODULE;
	if (clientModule === undefined) return ollamaClient();
	// The module is chosen at run time by the env var, so a static import cannot name it.
	const offline: { modelClient(): ModelClient } = await import(pathToFileURL(clientModule).href);
	return offline.modelClient();
}

export function option(args: string[], flag: string): string | undefined {
	const at = args.indexOf(flag);
	return at >= 0 ? args[at + 1] : undefined;
}

async function main(args: string[]): Promise<number> {
	const file = args.find((arg, index) => !arg.startsWith("--") && !(index > 0 && args[index - 1].startsWith("--")));
	if (file === undefined || !existsSync(file)) {
		process.stderr.write("usage: node answer_quality_score.ts <team_lead_questions.jsonl> [--model <m>] [--judge <m>] [--report <file>] [--answers <file>]\n");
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
	const judge = option(args, "--judge") ?? defaultJudge();
	const reportFile = option(args, "--report") ?? join(dirname(new URL(import.meta.url).pathname), "score-report.md");
	const client = await clientFromEnvironment();
	const started = Date.now();
	const score = await scoreOrchestrator(rows, model, judge, client, { answersFile: option(args, "--answers") });
	writeFileSync(reportFile, renderScoreReport(score, { model, judge, promptPath: REPORT_PROMPT_PATH }));
	const failures = score.perQuestion.filter((entry) => /^(Judge|Orchestrator) failed/.test(entry.note)).length;
	const seconds = ((Date.now() - started) / 1000).toFixed(0);
	process.stdout.write(`n=${score.perQuestion.length} mean=${score.mean.toFixed(3)} interval=${score.interval[0].toFixed(3)}..${score.interval[1].toFixed(3)} failures=${failures} seconds=${seconds} report=${reportFile}\n`);
	return 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
