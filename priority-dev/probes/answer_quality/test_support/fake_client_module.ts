import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tempFile } from "./lead_question_modules.ts";

/**
 * A model client module for ANSWER_QUALITY_CLIENT_MODULE. A prompt with a REFERENCE line is a judge call, and it scores FAKE_SCORE (default 0.7).
 * Any other prompt is an orchestrator call, and it answers "approved", or an escalation for a row whose id FAKE_ESCALATE_IDS lists (comma-separated).
 * When FAKE_CALLS_FILE is set, each call is appended there as one JSON line.
 */
const FAKE_CLIENT_SOURCE = `
import { appendFileSync } from "node:fs";
export function modelClient() {
	return {
		async complete(model, prompt) {
			const judge = /^REFERENCE:/m.test(prompt);
			if (process.env.FAKE_CALLS_FILE) appendFileSync(process.env.FAKE_CALLS_FILE, JSON.stringify({ kind: judge ? "judge" : "answer", model, prompt }) + "\\n");
			if (judge) return JSON.stringify({ score: Number(process.env.FAKE_SCORE ?? "0.7"), note: "Same decision." });
			const id = /PRIVATE-QUESTION-(q-\\d+):/.exec(prompt)?.[1];
			const escalate = (process.env.FAKE_ESCALATE_IDS ?? "").split(",").includes(id ?? "");
			return escalate ? "Escalate: the engineer must decide this." : "approved";
		},
	};
}
`;

export type FakeCall = { kind: "answer" | "judge"; model: string; prompt: string };

/** Run `node <entry> <args>` with the fake client. `calls` holds the prompts that the fake client saw. */
export function runWithFakeClient(entry: string, args: string[], env: Record<string, string> = {}) {
	const client = tempFile("fake_client.mjs", FAKE_CLIENT_SOURCE);
	const callsFile = join(dirname(client), "calls.jsonl");
	const result = spawnSync(process.execPath, [entry, ...args], {
		encoding: "utf8",
		env: { ...process.env, ANSWER_QUALITY_CLIENT_MODULE: client, FAKE_CALLS_FILE: callsFile, ...env },
	});
	const calls: FakeCall[] = existsSync(callsFile)
		? readFileSync(callsFile, "utf8")
				.split("\n")
				.filter((line) => line !== "")
				.map((line) => JSON.parse(line) as FakeCall)
		: [];
	return { status: result.status, stdout: result.stdout, stderr: result.stderr, calls };
}
