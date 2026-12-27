import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { exportOf, tempFile, type LeadQuestion } from "./lead_question_modules.ts";
import type { ModelClient } from "./scripted_model_client.ts";

/** The process port of the host contract: one command in, its exit code and output out. */
export type ProcessPort = {
	run(argv: string[], o: { cwd: string; env?: Record<string, string>; timeoutMs: number }): Promise<{ exitCode: number; stdout: string; stderr: string }>;
};
export type InspectionResult = { ok: true; answer: string } | { ok: false; reason: string };
export type Answered = { answer: string; extra?: Record<string, unknown> };
export type AnswerFunction = (row: LeadQuestion, model: string, client: ModelClient) => Promise<Answered>;
export type Tuning = { instructions: string; examples: object[] };

/**
 * The pinned contract of workspace_inspection/inspection_answer.ts: the answer function of a row for `scoreOrchestrator`'s `answer` option.
 * It replays the workspace of the row under `tmpRoot`, and runs one inspection through `ports` with `inspectorModel`. `mode` "offer" (the default)
 * offers the inspection in call 1. "always" asks call 1 of a row with a workspace for the INSPECT line.
 */
export type InspectionMode = "offer" | "always";
export type InspectionAnswer = (tuning: Tuning, options: { ports: ProcessPort; inspectorModel: string; tmpRoot: string; mode?: InspectionMode }) => AnswerFunction;
export const loadInspectionAnswer = () => exportOf<InspectionAnswer>("../workspace_inspection/inspection_answer.ts", "inspectionAnswer");

const HOST = "../../../hosts/durable/workspace_inspection";
export const loadQuoteInspection = () => exportOf<(childId: string, question: string, result: InspectionResult) => string>(`${HOST}/inspection_quote.ts`, "quoteInspection");
export const loadInspectionArgv = () => exportOf<(question: string, model: string, launch: undefined, folder: string) => string[]>(`${HOST}/workspace_inspection.ts`, "inspectionArgv");
export const loadTunedPrompt = () => exportOf<(tuning: Tuning) => (row: LeadQuestion) => string>("../orchestrator_tuning/tuned_orchestrator_prompt.ts", "tunedOrchestratorPrompt");

export const INSPECTION_ANSWER = "FAKE-INSPECTION-ANSWER: the queue test fails on the order.";
export const INSPECTOR_MODEL = "ollama/inspector-model";
export const TUNING: Tuning = { instructions: "TUNING-INSTRUCTIONS: keep the choice the engineer already made.", examples: [] };

/** One run of the fake `pi`: its argv, its folder, and the text of a.txt in that folder at the time of the run (null when there is none). */
export type PortCall = { argv: string[]; cwd: string; timeoutMs: number; aText: string | null };

/** A process port that records each run and answers as the fake `pi` does: `reply`, or by default exit 0 with INSPECTION_ANSWER. */
export function recordingPort(reply: { exitCode: number; stdout: string; stderr?: string } = { exitCode: 0, stdout: `${INSPECTION_ANSWER}\n` }) {
	const calls: PortCall[] = [];
	const port: ProcessPort = {
		async run(argv, options) {
			const aFile = join(options.cwd, "a.txt");
			calls.push({ argv: [...argv], cwd: options.cwd, timeoutMs: options.timeoutMs, aText: existsSync(aFile) ? readFileSync(aFile, "utf8") : null });
			return { stderr: "", ...reply };
		},
	};
	return { port, calls };
}

/**
 * A model client module for ANSWER_QUALITY_CLIENT_MODULE. A prompt with a REFERENCE line is a judge call, and it scores FAKE_SCORE (default 0.7).
 * An orchestrator call answers "INSPECT: which tests fail for <id>?" for a row that FAKE_INSPECT_IDS lists, while the prompt holds no inspection block.
 * It answers an escalation for a row that FAKE_ESCALATE_IDS lists, and "approved" otherwise. Each call is appended to FAKE_CALLS_FILE.
 */
const CLIENT_SOURCE = `
import { appendFileSync } from "node:fs";
const listed = (name, id) => (process.env[name] ?? "").split(",").includes(id);
export function modelClient() {
	return {
		async complete(model, prompt) {
			const judge = /^REFERENCE:/m.test(prompt);
			appendFileSync(process.env.FAKE_CALLS_FILE, JSON.stringify({ kind: judge ? "judge" : "answer", model, prompt }) + "\\n");
			if (judge) return JSON.stringify({ score: Number(process.env.FAKE_SCORE ?? "0.7"), note: "Same decision." });
			const id = [...prompt.matchAll(/PRIVATE-QUESTION-(q-\\d+):/g)].at(-1)?.[1] ?? "";
			if (listed("FAKE_INSPECT_IDS", id) && !prompt.includes("<workspace-inspection-data")) return "INSPECT: which tests fail for " + id + "?";
			return listed("FAKE_ESCALATE_IDS", id) ? "Escalate: the engineer must decide this." : "approved";
		},
	};
}
`;

/** A module for INSPECTION_PROCESS_MODULE: the recording fake `pi`. A prompt that names an id of FAKE_PI_FAIL_IDS exits 1. Each run is appended to FAKE_PROCESS_CALLS_FILE. */
const PROCESS_SOURCE = `
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
export function processPort() {
	return {
		async run(argv, options) {
			const aFile = join(options.cwd, "a.txt");
			const aText = existsSync(aFile) ? readFileSync(aFile, "utf8") : null;
			appendFileSync(process.env.FAKE_PROCESS_CALLS_FILE, JSON.stringify({ argv, cwd: options.cwd, timeoutMs: options.timeoutMs, aText }) + "\\n");
			const fail = (process.env.FAKE_PI_FAIL_IDS ?? "").split(",").filter(Boolean).some((id) => String(argv.at(-1)).includes(id));
			return fail ? { exitCode: 1, stdout: "", stderr: "model not found" } : { exitCode: 0, stdout: ${JSON.stringify(`${INSPECTION_ANSWER}\n`)}, stderr: "" };
		},
	};
}
`;

export type FakeCall = { kind: "answer" | "judge"; model: string; prompt: string };

const jsonLines = <T>(file: string): T[] =>
	existsSync(file)
		? readFileSync(file, "utf8")
				.split("\n")
				.filter((line) => line !== "")
				.map((line) => JSON.parse(line) as T)
		: [];

/** Run `node <entry> <args>` with the fake model client and the fake process port. */
export function runWithFakes(entry: string, args: string[], env: Record<string, string> = {}) {
	const client = tempFile("fake_client.mjs", CLIENT_SOURCE);
	const ports = join(dirname(client), "fake_process.mjs");
	writeFileSync(ports, PROCESS_SOURCE);
	const callsFile = join(dirname(client), "calls.jsonl");
	const portFile = join(dirname(client), "process_calls.jsonl");
	const result = spawnSync(process.execPath, [entry, ...args], {
		encoding: "utf8",
		env: { ...process.env, ANSWER_QUALITY_CLIENT_MODULE: client, INSPECTION_PROCESS_MODULE: ports, FAKE_CALLS_FILE: callsFile, FAKE_PROCESS_CALLS_FILE: portFile, ...env },
	});
	return { status: result.status, stdout: result.stdout, stderr: result.stderr, calls: jsonLines<FakeCall>(callsFile), portCalls: jsonLines<PortCall>(portFile) };
}
