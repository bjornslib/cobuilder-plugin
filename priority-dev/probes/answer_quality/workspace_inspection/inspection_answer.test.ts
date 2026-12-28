import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import {
	INSPECTION_ANSWER,
	INSPECTOR_MODEL,
	loadInspectionAnswer,
	loadInspectionArgv,
	loadQuoteInspection,
	loadTunedPrompt,
	recordingPort,
	TUNING,
	type Answered,
	type InspectionMode,
	type PortCall,
	type ProcessPort,
} from "../test_support/inspection_run_modules.ts";
import { exportOf, leadQuestion, leadQuestions, tempFile, type LeadQuestion } from "../test_support/lead_question_modules.ts";
import { JUDGE_MODEL, judgeReply, ORCHESTRATOR_MODEL, scriptedClient } from "../test_support/scripted_model_client.ts";
import { replayRepo, repoState, sessionFileAt } from "../test_support/workspace_repo.ts";

// Slice 21. The tuned orchestrator may inspect the workspace once for each row: the first reply may be one line "INSPECT: <question>". The run
// then inspects the replay of the workspace at the stop, and asks again with the quoted inspection. A second INSPECT reply is the answer as it is.

const QUESTION = "which tests fail?";
const ANSWER_IN_SECOND_CALL = "Run the queue tests again, then reply.";

/** A row whose stop is at 2026-12-02 10:30, after commit c2 of the replay repo. */
function rowWithWorkspace(cwd: string | undefined = undefined) {
	const repo = replayRepo();
	const row = leadQuestion(3, { sessionFile: sessionFileAt(cwd ?? repo.dir, [{ id: "leaf-q-003", at: "2026-12-02T10:30:00.000Z" }]), leafId: "leaf-q-003" });
	return { repo, row, before: repoState(repo.dir), tmpRoot: mkdtempSync(join(tmpdir(), "inspection-root-")) };
}

async function answerOf(row: LeadQuestion, reply: (prompt: string, call: number) => string, port = recordingPort()) {
	const tmpRoot = mkdtempSync(join(tmpdir(), "inspection-root-"));
	let count = 0;
	const { client, calls } = scriptedClient([row], { answer: (_row, prompt) => reply(prompt, ++count) });
	const answer = (await loadInspectionAnswer())(TUNING, { ports: port.port, inspectorModel: INSPECTOR_MODEL, tmpRoot });
	const result: Answered = await answer(row, ORCHESTRATOR_MODEL, client);
	return { result, prompts: calls.map((call) => call.prompt), port, tmpRoot };
}

describe("inspectionAnswer", () => {
	it("asks once with the tuned prompt and the offer, and keeps a plain reply with no inspection", async () => {
		const { row } = rowWithWorkspace();
		const tuned = (await loadTunedPrompt())(TUNING)(row);
		const run = await answerOf(row, () => "approved");
		expect(run.prompts).toHaveLength(1);
		expect(run.prompts[0]?.startsWith(tuned)).toBe(true);
		expect(run.prompts[0]).toContain("INSPECT:");
		expect(run.result).toEqual({ answer: "approved", extra: { workspace: "replayed", inspection: null } });
		expect(run.port.calls).toEqual([]);
	});

	it("inspects the replay at the stop for an INSPECT reply, then asks again with the quoted inspection", async () => {
		const { row, repo } = rowWithWorkspace();
		const [quoteInspection, inspectionArgv, tuned] = [await loadQuoteInspection(), await loadInspectionArgv(), (await loadTunedPrompt())(TUNING)(row)];
		const run = await answerOf(row, (_prompt, call) => (call === 1 ? `  inspect: ${QUESTION}` : ANSWER_IN_SECOND_CALL));
		expect(run.port.calls).toHaveLength(1);
		const [inspected] = run.port.calls;
		expect(inspected?.argv).toEqual(inspectionArgv(QUESTION, INSPECTOR_MODEL, undefined, inspected?.cwd ?? ""));
		expect(inspected?.aText).toBe("v2");
		expect(relative(run.tmpRoot, inspected?.cwd ?? "").startsWith("..")).toBe(false);
		expect(relative(repo.dir, inspected?.cwd ?? "").startsWith("..")).toBe(true);
		expect(run.prompts).toHaveLength(2);
		expect(run.prompts[1]?.startsWith(tuned)).toBe(true);
		expect(run.prompts[1]).toContain(quoteInspection(row.id, QUESTION, { ok: true, answer: INSPECTION_ANSWER }));
		expect(run.result).toEqual({ answer: ANSWER_IN_SECOND_CALL, extra: { workspace: "replayed", inspection: { question: QUESTION, ok: true } } });
	});

	it("keeps a second INSPECT reply as the answer, and inspects only once", async () => {
		const { row } = rowWithWorkspace();
		const run = await answerOf(row, () => `INSPECT: ${QUESTION}`);
		expect(run.port.calls).toHaveLength(1);
		expect(run.prompts).toHaveLength(2);
		expect(run.result.answer).toBe(`INSPECT: ${QUESTION}`);
	});

	it("quotes a failed inspection, asks again, and saves the reason", async () => {
		const { row } = rowWithWorkspace();
		const port = recordingPort({ exitCode: 1, stdout: "", stderr: "model not found" });
		const run = await answerOf(row, (_prompt, call) => (call === 1 ? `INSPECT: ${QUESTION}` : ANSWER_IN_SECOND_CALL), port);
		expect(run.prompts).toHaveLength(2);
		expect(run.prompts[1]).toContain("<workspace-inspection-data");
		expect(run.result.answer).toBe(ANSWER_IN_SECOND_CALL);
		expect(run.result.extra?.inspection).toMatchObject({ question: QUESTION, ok: false, reason: expect.any(String) });
	});

	it("offers no inspection for a row with no workspace, runs none for an INSPECT reply, and saves the reason", async () => {
		const { row } = rowWithWorkspace("/nonexistent/priority-dev/gone-repo");
		const tuned = (await loadTunedPrompt())(TUNING)(row);
		const run = await answerOf(row, () => `INSPECT: ${QUESTION}`);
		expect(run.prompts).toHaveLength(1);
		expect(run.prompts[0]?.startsWith(tuned)).toBe(true);
		expect(run.prompts[0]?.length).toBeGreaterThan(tuned.length);
		expect(run.prompts[0]).not.toContain("INSPECT:");
		expect(run.port.calls).toEqual([]);
		expect(run.result).toEqual({ answer: `INSPECT: ${QUESTION}`, extra: { workspace: "no-repo", inspection: null } });
	});

	it("leaves the source repo as it was after an inspection", async () => {
		const { row, repo, before } = rowWithWorkspace();
		await answerOf(row, (_prompt, call) => (call === 1 ? `INSPECT: ${QUESTION}` : ANSWER_IN_SECOND_CALL));
		expect(repoState(repo.dir)).toEqual(before);
	});
});

// The replay folder of a row is deleted once its inspection returns: after a good, a failed, or a thrown inspection, and when call 2 rejects.
describe("inspectionAnswer, the replay folder", () => {
	const asksOnce = (_prompt: string, call: number) => (call === 1 ? `INSPECT: ${QUESTION}` : ANSWER_IN_SECOND_CALL);
	const throwingPort: { port: ProcessPort; calls: PortCall[] } = { calls: [], port: { run: async () => Promise.reject(new Error("ssh lost")) } };

	it.each([
		["a good inspection", recordingPort()],
		["an inspection that exits nonzero", recordingPort({ exitCode: 1, stdout: "", stderr: "model not found" })],
		["a port that throws", throwingPort],
	])("leaves tmpRoot empty after %s", async (_name, port) => {
		const { row } = rowWithWorkspace();
		const run = await answerOf(row, asksOnce, port);
		expect(run.result.answer).toBe(ANSWER_IN_SECOND_CALL);
		expect(readdirSync(run.tmpRoot)).toEqual([]);
	});

	it("leaves tmpRoot empty when the second orchestrator call rejects", async () => {
		const { row, tmpRoot } = rowWithWorkspace();
		let count = 0;
		const client = { complete: async () => (++count === 1 ? `INSPECT: ${QUESTION}` : Promise.reject(new Error("model down"))) };
		const port = recordingPort();
		const answer = (await loadInspectionAnswer())(TUNING, { ports: port.port, inspectorModel: INSPECTOR_MODEL, tmpRoot });
		await expect(answer(row, ORCHESTRATOR_MODEL, client)).rejects.toThrow("model down");
		expect(port.calls).toHaveLength(1);
		expect(readdirSync(tmpRoot)).toEqual([]);
	});
});

// Slice 21, the "always" mode: call 1 of a row with a workspace asks for the INSPECT line. A reply that is not an INSPECT line is the answer as it is.
// A row with no workspace gets the same single call in both modes. "offer" is the default.
async function answerIn(mode: InspectionMode | undefined, row: LeadQuestion, reply: (prompt: string, call: number) => string) {
	let count = 0;
	const { client, calls } = scriptedClient([row], { answer: (_row, prompt) => reply(prompt, ++count) });
	const port = recordingPort();
	const options = { ports: port.port, inspectorModel: INSPECTOR_MODEL, tmpRoot: mkdtempSync(join(tmpdir(), "inspection-root-")) };
	const answer = (await loadInspectionAnswer())(TUNING, mode === undefined ? options : { ...options, mode });
	const result: Answered = await answer(row, ORCHESTRATOR_MODEL, client);
	return { result, prompts: calls.map((call) => call.prompt), port };
}

describe("inspectionAnswer, the modes", () => {
	it("asks call 1 of a row with a workspace with another prompt in always mode, and each call-1 prompt holds the tuned prompt", async () => {
		const { row } = rowWithWorkspace();
		const tuned = (await loadTunedPrompt())(TUNING)(row);
		const [offer, always] = [await answerIn("offer", row, () => "approved"), await answerIn("always", row, () => "approved")];
		expect(offer.prompts).toHaveLength(1);
		expect(always.prompts).toHaveLength(1);
		expect(always.prompts[0]).not.toBe(offer.prompts[0]);
		expect(offer.prompts[0]).toContain(tuned);
		expect(always.prompts[0]).toContain(tuned);
	});

	it("uses the offer prompt when no mode is given", async () => {
		const { row } = rowWithWorkspace();
		const [byDefault, offer] = [await answerIn(undefined, row, () => "approved"), await answerIn("offer", row, () => "approved")];
		expect(byDefault.prompts).toEqual(offer.prompts);
	});

	it("inspects the replay at the stop for an INSPECT reply in always mode, then asks again with the quoted inspection", async () => {
		const { row } = rowWithWorkspace();
		const [quoteInspection, inspectionArgv] = [await loadQuoteInspection(), await loadInspectionArgv()];
		const run = await answerIn("always", row, (_prompt, call) => (call === 1 ? `INSPECT: ${QUESTION}` : ANSWER_IN_SECOND_CALL));
		expect(run.port.calls.map((call) => call.argv)).toEqual([inspectionArgv(QUESTION, INSPECTOR_MODEL, undefined, run.port.calls[0]?.cwd ?? "")]);
		expect(run.port.calls[0]?.aText).toBe("v2");
		expect(run.prompts).toHaveLength(2);
		expect(run.prompts[1]).toContain(quoteInspection(row.id, QUESTION, { ok: true, answer: INSPECTION_ANSWER }));
		expect(run.result).toMatchObject({ answer: ANSWER_IN_SECOND_CALL, extra: { workspace: "replayed", inspection: { question: QUESTION, ok: true } } });
	});

	it("takes a call-1 reply that is not an INSPECT line in always mode as the answer, with no inspection", async () => {
		const { row } = rowWithWorkspace();
		const run = await answerIn("always", row, () => "approved");
		expect(run.prompts).toHaveLength(1);
		expect(run.port.calls).toEqual([]);
		expect(run.result).toMatchObject({ answer: "approved", extra: { workspace: "replayed", inspection: null } });
	});

	it("asks a row with no workspace the same single prompt in both modes, and runs no inspection", async () => {
		const { row } = rowWithWorkspace("/nonexistent/priority-dev/gone-repo");
		const [offer, always] = [await answerIn("offer", row, () => `INSPECT: ${QUESTION}`), await answerIn("always", row, () => `INSPECT: ${QUESTION}`)];
		expect(always.prompts).toHaveLength(1);
		expect(always.prompts).toEqual(offer.prompts);
		expect(always.port.calls).toEqual([]);
		expect(always.result).toMatchObject({ answer: `INSPECT: ${QUESTION}`, extra: { workspace: "no-repo", inspection: null } });
	});
});

type Score = { perQuestion: { id: string; score: number; note: string }[]; mean: number };
type ScoreWithAnswer = (rows: LeadQuestion[], model: string, judge: string, client: unknown, options: { answer?: unknown; answersFile?: string }) => Promise<Score>;
const loadScore = () => exportOf<ScoreWithAnswer>("../answer_quality_score.ts", "scoreOrchestrator");

describe("scoreOrchestrator with an answer function", () => {
	it("takes the answer from the function, judges it, and saves the extra fields beside id, answer, and judgeReply", async () => {
		const rows = leadQuestions(3);
		const { client, calls } = scriptedClient(rows, { judge: () => judgeReply(0.8) });
		const seen: { id: string; model: string; client: unknown }[] = [];
		const answer = async (row: LeadQuestion, model: string, given: unknown): Promise<Answered> => {
			seen.push({ id: row.id, model, client: given });
			return { answer: `ANSWER-OF-${row.id}`, extra: { workspace: "replayed", inspection: null } };
		};
		const answersFile = join(mkdtempSync(join(tmpdir(), "answers-")), "answers.jsonl");
		const score = await (await loadScore())(rows, ORCHESTRATOR_MODEL, JUDGE_MODEL, client, { answer, answersFile });
		expect(seen.map((call) => call.id).sort()).toEqual(rows.map((row) => row.id));
		expect(seen.every((call) => call.model === ORCHESTRATOR_MODEL && call.client === client)).toBe(true);
		expect(calls.filter((call) => call.kind === "answer")).toEqual([]);
		expect(calls.filter((call) => call.kind === "judge").every((call) => call.prompt.endsWith(`ANSWER-OF-${call.id}`))).toBe(true);
		expect(score.mean).toBeCloseTo(0.8, 10);
		const saved = readFileSync(answersFile, "utf8").trim().split("\n").map((line) => JSON.parse(line) as Record<string, unknown>);
		expect(saved[0]).toEqual({ id: "q-001", answer: "ANSWER-OF-q-001", judgeReply: judgeReply(0.8), workspace: "replayed", inspection: null });
	});

	it("records an orchestrator failure for an answer function that rejects", async () => {
		const rows = leadQuestions(2);
		const { client } = scriptedClient(rows);
		const answer = async (row: LeadQuestion): Promise<Answered> => {
			if (row.id === "q-002") throw new Error("model down");
			return { answer: "approved" };
		};
		const score = await (await loadScore())(rows, ORCHESTRATOR_MODEL, JUDGE_MODEL, client, { answer, answersFile: tempFile("answers.jsonl", "") });
		expect(score.perQuestion.find((entry) => entry.id === "q-002")).toMatchObject({ score: 0, note: expect.stringMatching(/^Orchestrator failed/) });
		expect(score.perQuestion.find((entry) => entry.id === "q-001")?.note).not.toMatch(/failed/);
	});
});
