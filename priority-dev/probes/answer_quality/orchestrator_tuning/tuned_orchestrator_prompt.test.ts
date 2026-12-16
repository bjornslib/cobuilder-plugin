import { describe, expect, it } from "vitest";
import { exportOf, leadQuestion, leadQuestions, type LeadQuestion } from "../test_support/lead_question_modules.ts";
import { JUDGE_MODEL, judgeReply, ORCHESTRATOR_MODEL, scriptedClient, type ModelClient } from "../test_support/scripted_model_client.ts";

// Slice 20. The tuned orchestrator prompt: an instructions block and N examples, then the stop. The reference never appears.
type TuningExample = { sessionFile: string; question: string; lastResponse: string; reply: string };
type Tuning = { instructions: string; examples: TuningExample[] };
type TunedOrchestratorPrompt = (tuning: Tuning) => (row: LeadQuestion) => string;
type Scored = { perQuestion: { id: string; score: number; note: string }[]; mean: number };
type ScoreOrchestrator = (questions: LeadQuestion[], model: string, judge: string, client: ModelClient, options?: { prompt?: (row: LeadQuestion) => string }) => Promise<Scored>;

const loadPrompt = () => exportOf<TunedOrchestratorPrompt>("../orchestrator_tuning/tuned_orchestrator_prompt.ts", "tunedOrchestratorPrompt");
const loadScore = () => exportOf<ScoreOrchestrator>("../answer_quality_score.ts", "scoreOrchestrator");
const loadDefaultPrompt = () => exportOf<(row: LeadQuestion) => string>("../answer_quality_score.ts", "orchestratorPrompt");

const example = (n: number): TuningExample => ({
	sessionFile: `/sessions/outside/EXAMPLE-SESSION-${n}.jsonl`,
	question: `EXAMPLE-QUESTION-${n}: should the child open the pull request?`,
	lastResponse: `EXAMPLE-RESPONSE-${n}: the child stopped after the tests passed. Should it open the pull request?`,
	reply: `EXAMPLE-REPLY-${n}: keep the budget I chose and wait for the review.`,
});

const INSTRUCTIONS = "TUNING-INSTRUCTIONS: keep the choice the engineer already made. Do not approve a plan that he redirected.";
const TUNING: Tuning = { instructions: INSTRUCTIONS, examples: [example(1), example(2), example(3)] };

async function promptFor(row: LeadQuestion, tuning: Tuning = TUNING): Promise<string> {
	return (await loadPrompt())(tuning)(row);
}

describe("tunedOrchestratorPrompt, the shape of the prompt", () => {
	it("holds the instructions, then each example in order, then the question, then the last response, which ends the prompt", async () => {
		const row = leadQuestion(7);
		const prompt = await promptFor(row);
		const at = [
			prompt.indexOf(INSTRUCTIONS),
			...TUNING.examples.flatMap((entry) => [prompt.indexOf(entry.lastResponse), prompt.indexOf(entry.reply)]),
			prompt.indexOf(row.question),
			prompt.indexOf(row.lastResponse),
		];
		expect(at.every((position) => position >= 0)).toBe(true);
		expect([...at].sort((a, b) => a - b)).toEqual(at);
		expect(prompt.trimEnd().endsWith(row.lastResponse)).toBe(true);
	});

	it("shows the question and the last response of each example before the reply of that example", async () => {
		const prompt = await promptFor(leadQuestion(7));
		for (const entry of TUNING.examples) {
			const positions = [prompt.indexOf(entry.question), prompt.indexOf(entry.lastResponse), prompt.indexOf(entry.reply)];
			expect(positions.every((position) => position >= 0)).toBe(true);
			expect(positions[0]).toBeLessThan(positions[2]);
			expect(positions[1]).toBeLessThan(positions[2]);
		}
	});

	it("holds each example once, and the instructions once", async () => {
		const prompt = await promptFor(leadQuestion(7));
		for (const entry of TUNING.examples) expect(prompt.split(entry.reply)).toHaveLength(2);
		expect(prompt.split(INSTRUCTIONS)).toHaveLength(2);
	});

	it("works with no examples: the instructions come before the stop", async () => {
		const row = leadQuestion(7);
		const prompt = await promptFor(row, { instructions: INSTRUCTIONS, examples: [] });
		expect(prompt.indexOf(INSTRUCTIONS)).toBeGreaterThanOrEqual(0);
		expect(prompt.indexOf(INSTRUCTIONS)).toBeLessThan(prompt.indexOf(row.question));
		expect(prompt).toContain(row.lastResponse);
	});

	it("keeps the base task of the orchestrator prompt: the question and the whole last response of the stop", async () => {
		const row = leadQuestion(7);
		const prompt = await promptFor(row);
		const base = (await loadDefaultPrompt())(row);
		for (const line of base.split("\n").slice(0, 2)) expect(prompt).toContain(line);
	});

	it("never holds the reference, the origin, or the confirmation of the row", async () => {
		const row = leadQuestion(7);
		const prompt = await promptFor(row);
		expect(prompt).not.toContain(row.reference);
		expect(prompt).not.toContain(row.sessionFile);
		expect(prompt).not.toContain(row.leafId);
		expect(prompt).not.toContain(row.confirmedBy);
	});

	it("never holds the session file of an example", async () => {
		const prompt = await promptFor(leadQuestion(7));
		for (const entry of TUNING.examples) expect(prompt).not.toContain(entry.sessionFile);
	});

	it("is the same text for the same row, and differs between rows only in the stop", async () => {
		const first = await promptFor(leadQuestion(1));
		const again = await promptFor(leadQuestion(1));
		expect(again).toBe(first);
		const second = await promptFor(leadQuestion(2));
		expect(second.slice(0, second.indexOf("PRIVATE-QUESTION-q-002"))).toBe(first.slice(0, first.indexOf("PRIVATE-QUESTION-q-001")));
	});
});

describe("scoreOrchestrator with a tuned prompt", () => {
	const run = async (rows: LeadQuestion[], prompt?: (row: LeadQuestion) => string) => {
		const scoreOrchestrator = await loadScore();
		const { client, calls } = scriptedClient(rows, { judge: () => judgeReply(0.6) });
		const result = await scoreOrchestrator(rows, ORCHESTRATOR_MODEL, JUDGE_MODEL, client, prompt === undefined ? undefined : { prompt });
		return { result, calls };
	};

	it("asks the orchestrator model with the tuned prompt for each row", async () => {
		const rows = leadQuestions(3);
		const tuned = (await loadPrompt())(TUNING);
		const { calls } = await run(rows, tuned);
		const asked = calls.filter((call) => call.kind === "answer");
		expect(asked).toHaveLength(3);
		for (const call of asked) expect(call.prompt).toBe(tuned(rows.find((row) => row.id === call.id) as LeadQuestion));
	});

	it("gives the judge the same prompt as an untuned run: no instructions, no examples", async () => {
		const rows = leadQuestions(3);
		const plain = await run(rows);
		const tuned = await run(rows, (await loadPrompt())(TUNING));
		const judged = (calls: typeof plain.calls) => calls.filter((call) => call.kind === "judge").sort((a, b) => a.id.localeCompare(b.id));
		expect(judged(tuned.calls).map((call) => call.prompt)).toEqual(judged(plain.calls).map((call) => call.prompt));
		for (const call of judged(tuned.calls)) expect(call.prompt).not.toContain(INSTRUCTIONS);
	});

	it("scores the same way as before: the mean of the judge scores", async () => {
		const { result } = await run(leadQuestions(4), (await loadPrompt())(TUNING));
		expect(result.mean).toBeCloseTo(0.6, 10);
	});

	it("uses the untuned prompt when no prompt option is given", async () => {
		const rows = leadQuestions(2);
		const { calls } = await run(rows);
		const defaultPrompt = await loadDefaultPrompt();
		for (const call of calls.filter((entry) => entry.kind === "answer")) expect(call.prompt).toBe(defaultPrompt(rows.find((row) => row.id === call.id) as LeadQuestion));
	});
});
