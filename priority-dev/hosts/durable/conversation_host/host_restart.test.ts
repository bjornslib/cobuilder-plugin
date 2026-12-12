import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { startHostProcess } from "../test_support/host_process.ts";
import { loadAdmitHostInput, loadStartHost } from "../test_support/host_modules.ts";
import { DELEGATE_PHRASE, SCRIPTED_MODEL, scriptedModel, TASK_INTRO, TEAM_LEAD_ANSWER, type ScriptedModel } from "../test_support/scripted_model.ts";
import { context, textsOf, waitUntil } from "../test_support/transcript_reader.ts";

// Slice 2: a host kill keeps every report. A real child process runs the host and gets SIGKILL; the test then restarts
// the host in this process on the same SQLite store file, with a fresh scripted model, and reads what the store kept.

const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const reports = (texts: string[]) => texts.filter((text) => text.startsWith("[Agent result]"));
const FIRST_REQUEST = 60_000;

let dir: string;
let storeFile: string;
let model: ScriptedModel;
const open: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "host-restart-"));
	storeFile = join(dir, "store.sqlite");
	model = scriptedModel();
});

afterEach(async () => {
	for (const harness of open.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

async function restart() {
	const startHost = await loadStartHost();
	const host = await startHost({ storeFile, model: SCRIPTED_MODEL, models: model.models });
	open.push(host.harness);
	return host;
}

async function killAfter(scenario: Parameters<typeof startHostProcess>[1]) {
	const proc = await startHostProcess(storeFile, scenario);
	expect(await proc.kill(), "the process ends by SIGKILL").toBe("SIGKILL");
	return proc;
}

/** The conversation id of the team lead, read from the Agents report: `[Agent result] {"target":"15",...}`. */
function teamLeadOf(report: string | undefined): string {
	const json = JSON.parse((report ?? "").slice("[Agent result]".length)) as { target?: string | number };
	return String(json.target);
}

describe("kill -9 while a team lead works", () => {
	it(
		"finds the same orchestrator on the same store file, with what it said before the kill",
		async () => {
			const proc = await killAfter("team-lead-working");
			const host = await restart();
			expect(host.orchestratorId).toBe(proc.orchestratorId);
			expect(await textsOf(host.harness, host.orchestratorId, "assistant")).toContain("Delegated.");
		},
		FIRST_REQUEST,
	);

	it(
		"resumes the team lead and the orchestrator, and the orchestrator gets the report once",
		async () => {
			await killAfter("team-lead-working");
			const host = await restart();
			const users = await waitUntil(
				() => textsOf(host.harness, host.orchestratorId, "user"),
				(texts) => reports(texts).length > 0,
				20_000,
			);
			const answers = await waitUntil(
				() => textsOf(host.harness, host.orchestratorId, "assistant"),
				(texts) => texts.includes("Report received."),
			);
			await settle(500);
			const finalUsers = await textsOf(host.harness, host.orchestratorId, "user");
			const finalAnswers = await textsOf(host.harness, host.orchestratorId, "assistant");

			expect(reports(users)).toHaveLength(1);
			expect(reports(users)[0]).toContain(TEAM_LEAD_ANSWER);
			expect(answers).toContain("Report received.");
			expect(reports(finalUsers)).toHaveLength(1);
			expect(finalAnswers.filter((text) => text === "Report received.")).toHaveLength(1);
			expect(model.calls.filter((call) => call.lastText.startsWith("[Agent result]"))).toHaveLength(1);
		},
		FIRST_REQUEST,
	);

	it(
		"runs the interrupted task of the team lead once: the team lead resumes, and the task is not sent again",
		async () => {
			await killAfter("team-lead-working");
			const host = await restart();
			const users = await waitUntil(
				() => textsOf(host.harness, host.orchestratorId, "user"),
				(texts) => reports(texts).length > 0,
				20_000,
			);
			await settle(500);
			const teamLead = teamLeadOf(reports(users)[0]);
			const tasks = (await textsOf(host.harness, teamLead, "user")).filter((text) => text.startsWith(TASK_INTRO));
			const answers = (await textsOf(host.harness, teamLead, "assistant")).filter((text) => text.includes(TEAM_LEAD_ANSWER));
			expect(tasks).toHaveLength(1);
			expect(answers).toHaveLength(1);
			expect(model.calls.filter((call) => call.lastText.startsWith(TASK_INTRO))).toHaveLength(1);
		},
		FIRST_REQUEST,
	);

	it(
		"does not delegate again after the restart",
		async () => {
			await killAfter("team-lead-working");
			const host = await restart();
			await waitUntil(
				() => textsOf(host.harness, host.orchestratorId, "assistant"),
				(texts) => texts.includes("Report received."),
				20_000,
			);
			await settle(500);
			const delegations = (await textsOf(host.harness, host.orchestratorId, "user")).filter((text) => text.includes(DELEGATE_PHRASE));
			expect(delegations).toHaveLength(1);
			expect(model.calls.filter((call) => call.lastText.includes(DELEGATE_PHRASE))).toHaveLength(0);
		},
		FIRST_REQUEST,
	);

	it(
		"keeps the report to one after two kills in a row",
		async () => {
			await killAfter("team-lead-working");
			await killAfter("team-lead-working"); // the second process resumes the team lead, holds it again, and dies too
			const host = await restart();
			const users = await waitUntil(
				() => textsOf(host.harness, host.orchestratorId, "user"),
				(texts) => reports(texts).length > 0,
				20_000,
			);
			await waitUntil(
				() => textsOf(host.harness, host.orchestratorId, "assistant"),
				(texts) => texts.includes("Report received."),
			);
			await settle(500);
			expect(reports(users)).toHaveLength(1);
			expect(reports(await textsOf(host.harness, host.orchestratorId, "user"))).toHaveLength(1);
			const delegations = (await textsOf(host.harness, host.orchestratorId, "user")).filter((text) => text.includes(DELEGATE_PHRASE));
			expect(delegations).toHaveLength(1);
		},
		FIRST_REQUEST * 2,
	);
});

describe("kill -9 while the orchestrator answers a report", () => {
	it(
		"keeps the one report, answers it once, and does not run the finished team lead again",
		async () => {
			await killAfter("report-in-flight");
			const host = await restart();
			await waitUntil(
				() => textsOf(host.harness, host.orchestratorId, "assistant"),
				(texts) => texts.includes("Report received."),
				20_000,
			);
			await settle(500);
			const users = await textsOf(host.harness, host.orchestratorId, "user");
			const answers = await textsOf(host.harness, host.orchestratorId, "assistant");
			expect(reports(users)).toHaveLength(1);
			expect(answers.filter((text) => text === "Report received.")).toHaveLength(1);
			expect(model.calls.filter((call) => call.lastText.startsWith("[Agent result]"))).toHaveLength(1);
			expect(model.calls.filter((call) => call.lastText.startsWith(TASK_INTRO))).toHaveLength(0);
		},
		FIRST_REQUEST,
	);
});

describe("kill -9 after everything settled", () => {
	it(
		"does not send the answered report again, and runs no team lead",
		async () => {
			await killAfter("all-done");
			const host = await restart();
			await settle(1500);
			const users = await textsOf(host.harness, host.orchestratorId, "user");
			const answers = await textsOf(host.harness, host.orchestratorId, "assistant");
			expect(reports(users)).toHaveLength(1);
			expect(answers.filter((text) => text === "Report received.")).toHaveLength(1);
			expect(model.calls.filter((call) => call.lastText.startsWith("[Agent result]") || call.lastText.startsWith(TASK_INTRO))).toHaveLength(0);
		},
		FIRST_REQUEST,
	);
});

describe("kill -9 after a host input was answered", () => {
	it(
		"keeps the input and its answer in the same orchestrator",
		async () => {
			const proc = await killAfter("input-answered");
			const host = await restart();
			expect(host.orchestratorId).toBe(proc.orchestratorId);
			expect(await textsOf(host.harness, host.orchestratorId, "user")).toContain("pre-kill input");
			expect(await textsOf(host.harness, host.orchestratorId, "assistant")).toContain("Heard: pre-kill input");
		},
		FIRST_REQUEST,
	);

	it(
		"admits nothing when the same requestId arrives again after the restart",
		async () => {
			await killAfter("input-answered");
			const host = await restart();
			const admitHostInput = await loadAdmitHostInput();
			await admitHostInput(host.harness, host.orchestratorId, "pre-kill input", "kill-input-1");
			await settle(800);
			const users = (await textsOf(host.harness, host.orchestratorId, "user")).filter((text) => text.includes("pre-kill input"));
			expect(users).toHaveLength(1);
			expect(model.calls.filter((call) => call.lastText.includes("pre-kill input"))).toHaveLength(0);
		},
		FIRST_REQUEST,
	);
});

describe("probes/host_survival/host_kill_and_restart.ts", () => {
	// The probe runs the whole scripted kill: it starts a host process, sends SIGKILL while the team lead works, restarts the host,
	// and counts the "[Agent result]" inputs of the orchestrator. PROBE_MODELS_MODULE swaps the real provider for the scripted model
	// (see test_support/probe_models.ts), so no key and no network is needed. The probe prints `verdict: <json>` and exits 0 when it holds.
	const probeDir = join(import.meta.dirname, "..", "..", "..", "probes", "host_survival");
	const probe = join(probeDir, "host_kill_and_restart.ts");
	const probeModels = join(import.meta.dirname, "..", "test_support", "probe_models.ts");

	function runProbe(): Promise<{ code: number | null; output: string }> {
		return new Promise((resolve) => {
			const env = { ...process.env, PROBE_STORE: storeFile, PROBE_MODELS_MODULE: probeModels };
			const child = spawn(process.execPath, [probe], { cwd: probeDir, env, stdio: ["ignore", "pipe", "pipe"] });
			let output = "";
			child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
			child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()));
			const timer = setTimeout(() => child.kill("SIGKILL"), 90_000);
			child.once("exit", (code) => {
				clearTimeout(timer);
				resolve({ code, output });
			});
		});
	}

	it(
		"kills the host while the team lead works, restarts it, and records one report, with both conversations resumed",
		async () => {
			expect(existsSync(probe), "the probe file must exist").toBe(true);
			const { code, output } = await runProbe();
			expect(code, output).toBe(0);
			const line = output.split("\n").reverse().find((text) => text.includes("verdict: "));
			expect(line, "the probe prints a `verdict: <json>` line").toBeDefined();
			const verdict = JSON.parse((line as string).slice((line as string).indexOf("verdict: ") + "verdict: ".length)) as Record<string, unknown>;
			expect(verdict).toMatchObject({
				killedBy: "SIGKILL",
				reportCount: 1,
				orchestratorResumed: true,
				teamLeadResumed: true,
				answeredAfterReport: true,
			});
		},
		120_000,
	);
});
