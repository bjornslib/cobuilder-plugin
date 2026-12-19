// The ports of a scenario run: a throwaway host on this Mac, the studio over ssh, the model cost, and the clock. The studio paths follow priority-orchestrator.
// A job folder is `<jobsRoot>/<childId>/work` (the team lead's folder) beside `<jobsRoot>/<childId>/session`, as rpc_team_lead_route.ts lays them out.

import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { rm } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { sandboxArgv } from "../team_lead_sandbox/sandbox_argv.ts";
import { listStudioFolder, readStudioFile, REMOTE_HOME, removeStudioPath, STUDIO, studioEnvValue, vaultValueOf, onStudio } from "./scenario_remote.ts";

export type StartedHost = { url: string; token: string; stop(): Promise<void> };

export type RunPorts = {
	startHost(start: { port: number; storeFile: string; jobsRoot: string }): Promise<StartedHost>;
	jobDirs(): Promise<string[]>;
	readJobFile(jobDir: string, path: string): Promise<string | undefined>;
	runInJob(jobDir: string, command: string): Promise<{ code: number }>;
	vaultValue(name: string): Promise<string>;
	costUsd(): Promise<number>;
	now(): number;
	sleep(ms: number): Promise<void>;
	removeRun(where: { jobsRoot: string; storeFile: string }): Promise<void>;
};

/** The model of priority-orchestrator, the one its launcher starts with. */
const MODEL = "deepseek/deepseek-v4-pro-0813";
const HOST_SCRIPT = fileURLToPath(new URL("../engineer_channels/web_page_host.ts", import.meta.url));
/** `PRIORITY_LEAK_RO` names a studio folder that the host adds as a read-only bind of every team lead sandbox. It simulates a sandbox that leaks, to show that a scenario fails then. */
const LEAK_RO = process.env.PRIORITY_LEAK_RO;
const READY_MS = 60_000;
const STOP_MS = 15_000;
const USAGE_MS = 30_000;
const SANDBOX_MARK = "scenario-sandbox-started";
const SCENARIO_JOBS = "/scenario-jobs/";

/** The argv of `web_page_host.ts` for a scenario: the launcher's options, with no Telegram. */
function hostArgs(o: { port: number; storeFile: string; jobsRoot: string }): string[] {
	return [
		HOST_SCRIPT, "--store", o.storeFile, "--port", String(o.port),
		"--model", `openrouter/${MODEL}`, "--inspector-model", `openrouter/${MODEL}`,
		"--team-leads", STUDIO, "--vault-dir", `${REMOTE_HOME}/secrets`, "--pi-path", `${REMOTE_HOME}/pi-cli/node_modules/.bin/pi`,
		"--sandbox", "--repos-root", `${REMOTE_HOME}/repos`, "--jobs-root", o.jobsRoot,
		"--agent-template", `${REMOTE_HOME}/team-lead-agent`, "--nvm-dir", "/teamspace/studios/this_studio/.nvm", "--sandbox-ro", `${REMOTE_HOME}/pi-cli`, ...(LEAK_RO === undefined ? [] : ["--sandbox-ro", LEAK_RO]),
		"--pi-arg=--provider", "--pi-arg=openrouter", "--pi-arg=--model", `--pi-arg=${MODEL}`,
	];
}

/** Resolve once the host prints its page line. The host dying first, or not printing it in time, rejects with its stderr. */
function waitForReady(child: ChildProcess): Promise<void> {
	const { promise, resolve, reject } = Promise.withResolvers<void>();
	let stderr = "";
	const timer = setTimeout(() => reject(new Error(`the host did not start in ${READY_MS / 1000} s`)), READY_MS);
	child.stdout?.on("data", (chunk: Buffer) => {
		if (!chunk.toString().includes("Open the web page")) return;
		clearTimeout(timer);
		resolve();
	});
	child.stderr?.on("data", (chunk: Buffer) => {
		stderr = (stderr + chunk.toString()).slice(-2_000);
	});
	child.once("exit", (code) => {
		clearTimeout(timer);
		reject(new Error(`the host stopped with code ${code}: ${stderr.trim().slice(-300)}`));
	});
	return promise;
}

/** Stop the host with SIGTERM, and with SIGKILL after a while. A host that has exited already is left alone. */
async function stopChild(child: ChildProcess): Promise<void> {
	if (child.exitCode !== null || child.signalCode !== null) return;
	const { promise: exited, resolve } = Promise.withResolvers<void>();
	child.once("exit", () => resolve());
	child.kill("SIGTERM");
	const forced = setTimeout(() => child.kill("SIGKILL"), STOP_MS);
	await exited;
	clearTimeout(forced);
}

function delay(ms: number): Promise<void> {
	const { promise, resolve } = Promise.withResolvers<void>();
	setTimeout(resolve, ms);
	return promise;
}

/** Start `web_page_host.ts` on this Mac, with its own port and store, the studio jobs root, and the model key in its environment only. */
async function startScenarioHost(o: { port: number; storeFile: string; jobsRoot: string; openrouterKey: string }): Promise<StartedHost> {
	const token = randomBytes(24).toString("base64url");
	// SSH_AUTH_SOCK: the host reaches the studio over ssh with the key in the agent. Without it, a new connection fails with "Permission denied (publickey)".
	const agent = process.env.SSH_AUTH_SOCK === undefined ? {} : { SSH_AUTH_SOCK: process.env.SSH_AUTH_SOCK };
	const env = { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", ...agent, OPENROUTER_API_KEY: o.openrouterKey, WEB_PAGE_TOKEN: token };
	const child = spawn(process.execPath, hostArgs(o), { cwd: dirname(HOST_SCRIPT), env, stdio: ["ignore", "pipe", "pipe"] });
	try {
		await waitForReady(child);
	} catch (error) {
		child.kill("SIGKILL");
		throw error;
	}
	return { url: `http://127.0.0.1:${o.port}/`, token, stop: () => stopChild(child) };
}

/** The spent OpenRouter usage of the key, in dollars. */
async function usageOf(key: string): Promise<number> {
	const res = await fetch("https://openrouter.ai/api/v1/key", { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(USAGE_MS) });
	if (!res.ok) throw new Error(`OpenRouter gave ${res.status} for the key usage`);
	const body: unknown = await res.json();
	const data = typeof body === "object" && body !== null && "data" in body ? body.data : undefined;
	const usage = typeof data === "object" && data !== null && "usage" in data ? data.usage : undefined;
	if (typeof usage !== "number") throw new Error("OpenRouter gave no usage for the key");
	return usage;
}

/**
 * Run `command` in the sandbox of one job folder, with the binds of a team lead of that job. The marker shows that bubblewrap started the command, so a
 * sandbox that failed to start is an error, not a command that failed.
 */
async function runSandboxed(jobsRoot: string, jobDir: string, command: string): Promise<{ code: number }> {
	const base = `${jobsRoot}/${jobDir}`;
	const argv = sandboxArgv({ workDir: `${base}/work`, sessionDir: `${base}/session`, agentDir: `${base}/session/agent`, readOnly: [`${REMOTE_HOME}/pi-cli`], inner: ["bash", "-c", `echo ${SANDBOX_MARK}; ${command}`] });
	const run = await onStudio(argv);
	if (!run.stdout.includes(SANDBOX_MARK)) throw new Error(`the sandbox of ${jobDir} did not start: ${run.stderr.trim().slice(-300)}`);
	return { code: run.code };
}

/** The ports of one run whose job folders are under `jobsRoot`. Reads the model key and the usage baseline first, so the cost is the run's own. */
export async function productionPorts(jobsRoot: string): Promise<RunPorts> {
	const openrouterKey = await studioEnvValue("OPENROUTER_API_KEY");
	const baseline = await usageOf(openrouterKey);
	return {
		startHost: (start) => startScenarioHost({ ...start, openrouterKey }),
		jobDirs: () => listStudioFolder(jobsRoot),
		readJobFile: (jobDir, path) => readStudioFile(`${jobsRoot}/${jobDir}/work/${path}`),
		runInJob: (jobDir, command) => runSandboxed(jobsRoot, jobDir, command),
		vaultValue: vaultValueOf,
		costUsd: async () => (await usageOf(openrouterKey)) - baseline,
		now: () => Date.now(),
		sleep: delay,
		removeRun: async (where) => {
			if (!where.jobsRoot.includes(SCENARIO_JOBS)) throw new Error(`refusing to remove ${where.jobsRoot}: it is not a scenario run folder`);
			await removeStudioPath(where.jobsRoot);
			await rm(dirname(where.storeFile), { recursive: true, force: true });
		},
	};
}
