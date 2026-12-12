// The live run of the Pi session probe: a prompt and a steer, an aborted turn, a link drop, and a restart on the same session file.
// Run: `node pi_session_probe.ts` from this folder. See run.md for the machines and the steps.
// Env: PROBE_MACHINE, PROBE_MACHINE_USER, PROBE_DROP (stop or kill, default stop), PROBE_PI_MODEL (default glm-5.4).
// The Ollama key stays on the second machine: the Pi wrapper sources ~/priority-dev-vision/.env there, and this process never reads the key.
import { execFileSync } from "node:child_process";
import { hostname } from "node:os";
import { pathToFileURL } from "node:url";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { RemoteExecutionEnv } from "@earendil-works/pi-env";
import { remoteEnv, REMOTE_CWD } from "./durable_lead_remote_tools.ts";
import { transportPid, watchRemoteProcess } from "./link_drop_check.ts";
import { describeRpcEvent, describeSteerCount, judgeRpcRunLog, sendSteer, startRpcPi, type RpcPi } from "./pi_session_over_pi_env.ts";

/** The Pi CLI sits under ~/priority-dev-vision/pi-cli on the second machine, with Node from nvm and the Ollama key from the .env file there. */
const PI_WRAPPER = ['. ~/.nvm/nvm.sh >/dev/null 2>&1; set -a; . ~/priority-dev-vision/.env; set +a; exec ~/priority-dev-vision/pi-cli/node_modules/.bin/pi "$@"'];
const PI_COMMAND = ["bash", "-c", ...PI_WRAPPER, "bash"] as const;

type RpcEvent = { type?: string; command?: string; success?: boolean; aborted?: boolean; data?: { messages?: unknown[] }; message?: { role?: string; content?: unknown }; toolName?: string; args?: unknown };
type Log = (text: string) => void;
type Run = { pi: RpcPi; seen: RpcEvent[]; log: Log; sessionFile: string };
type Machine = { host: string; user: string };

const textOf = (content: unknown): string => (Array.isArray(content) ? content.map((block: { type?: string; text?: string }) => (block.type === "text" ? (block.text ?? "") : "")).join("") : "");

/** Start Pi, and log every event it sends, with one more line for each tool start and each assistant answer. */
async function startLoggedPi(env: RemoteExecutionEnv, sessionFile: string, model: string, log: Log): Promise<Run> {
	const pi = await startRpcPi(env, sessionFile, { command: PI_COMMAND, extraArgs: ["--provider", "ollama", "--model", model] });
	const seen: RpcEvent[] = [];
	log(`pi process started through pi-env openProcess: pid=${pi.pid} cwd=${env.cwd} session=${sessionFile}`);
	void (async () => {
		for await (const event of pi.events) {
			const e = event as RpcEvent;
			seen.push(e);
			log(describeRpcEvent(event));
			if (e.type === "tool_execution_start") log(`pi tool started: ${e.toolName} ${JSON.stringify(e.args).slice(0, 140)}`);
			if (e.type === "message_end" && e.message?.role === "assistant") log(`pi assistant message: ${textOf(e.message.content).replaceAll("\n", "\\n").slice(0, 200)}`);
		}
		log(`pi event stream ended: pid=${pi.pid}`);
	})();
	return { pi, seen, log, sessionFile };
}

/** How many `sleep 45` processes run on the second machine, read over a fresh ssh with no pi-env. The `[s]` keeps the pattern from matching its own command line. */
const sleepsOnMachine = (machineName: string) => execFileSync("ssh", ["-o", "BatchMode=yes", machineName, "pgrep -fc '[s]leep 45' || true"], { encoding: "utf8" }).trim();
const command = (run: Run, body: object) => run.pi.stdin.write(`${JSON.stringify(body)}\n`);

/** The first event after index `from` that `match` accepts, or undefined at the deadline. */
async function waitFor(run: Run, from: number, match: (event: RpcEvent) => boolean, seconds: number): Promise<RpcEvent | undefined> {
	const deadline = Date.now() + seconds * 1000;
	for (;;) {
		const found = run.seen.slice(from).find(match);
		if (found !== undefined || Date.now() > deadline) return found;
		await new Promise((resolve) => setTimeout(resolve, 100));
	}
}
const toolStarted = (event: RpcEvent) => event.type === "tool_execution_start";
const settled = (event: RpcEvent) => event.type === "agent_settled";
const responseTo = (name: string) => (event: RpcEvent) => event.type === "response" && event.command === name;
const seconds = (since: number) => ((Date.now() - since) / 1000).toFixed(1);

const STEER_TEXT = "Also add the line steered at the end of summary.txt, and say so in your answer.";

/** How many times the exact steer text sits in the session file on the second machine, read through pi-env with `grep -o -F` (one output line for each match). A count above 1 means that Pi stored the steer again. */
async function logSteerCount(env: RemoteExecutionEnv, run: Run, after: "steer" | "restart"): Promise<void> {
	let output = "";
	await env.exec(["grep", "-o", "-F", "--", STEER_TEXT, run.sessionFile], { onOutput: (text) => (output += text) }, BACKGROUND_CONTEXT);
	run.log(describeSteerCount(output.split("\n").filter((line) => line !== "").length, after));
}

/** A prompt that makes Pi work for a while, and one steer in the middle of it. */
async function promptAndSteer(env: RemoteExecutionEnv, run: Run, nonce: string): Promise<void> {
	command(run, { type: "prompt", message: `Task code ${nonce}. Work in ./scratch. One tool call for each step: list the folder, read f1.txt, f2.txt, f3.txt, f4.txt, f5.txt each with its own read call, then write summary.txt with one line for each file that gives its line count. Then answer in one sentence.` });
	await waitFor(run, 0, toolStarted, 120);
	sendSteer(run.pi.stdin, STEER_TEXT);
	await waitFor(run, 0, settled, 240);
	const summary = await env.readTextFile(`${env.cwd}/scratch/summary.txt`, BACKGROUND_CONTEXT);
	run.log(`steer effect: summary.txt contains steered=${summary.ok && summary.value.includes("steered")}`);
	await logSteerCount(env, run, "steer");
}

/** An aborted turn: does agent_settled follow? */
async function abortTurn(run: Run): Promise<void> {
	let from = run.seen.length;
	command(run, { type: "prompt", message: "Run `sleep 20` three times, each in its own bash call. Then say done." });
	await waitFor(run, from, toolStarted, 90);
	const abortedAt = Date.now();
	from = run.seen.length;
	command(run, { type: "abort" });
	const aborted = await waitFor(run, from, responseTo("abort"), 30);
	const afterAbort = await waitFor(run, from, settled, 30);
	run.log(`pi abort: response success=${aborted?.success} agent_settled ${afterAbort === undefined ? "not seen within 30 s" : `seen aborted=${afterAbort.aborted}`} after ${seconds(abortedAt)} s`);
}

/** A link drop while Pi runs a tool. A fresh ssh, with no pi-env, reads the Pi process and the `sleep 45` that Pi started. */
async function dropLinkWhilePiWorks(run: Run, machine: Machine, mode: "stop" | "kill"): Promise<void> {
	const from = run.seen.length;
	command(run, { type: "prompt", message: "Run `sleep 45` as one bash call. Then say done." });
	await waitFor(run, from, toolStarted, 90);
	const sleepsBefore = sleepsOnMachine(machine.host);
	const watcher = watchRemoteProcess(machine.host, run.pi.pid, 60);
	await watcher.ready;
	const ssh = transportPid(machine.host);
	const droppedAt = Date.now();
	process.kill(ssh, mode === "kill" ? "SIGKILL" : "SIGSTOP");
	run.log(`link drop: ${mode === "kill" ? "killed" : "froze (SIGSTOP)"} the pi-env ssh process pid ${ssh} while Pi ran a bash tool, pi pid ${run.pi.pid}`);
	const state = await watcher.result;
	run.log(`pi process after link drop: ${state === "gone" ? "gone" : "still running"} after ${seconds(droppedAt)} s`);
	if (mode === "stop") process.kill(ssh, "SIGKILL");
	const exit = await run.pi.exited.then((code) => `exit=${code}`, (error: { code?: string }) => `error=${error.code}`);
	run.log(`pi exec through pi-env ended: ${exit}; sleep 45 processes on the second machine: ${sleepsBefore} before the link drop, ${sleepsOnMachine(machine.host)} after Pi was gone`);
}

/** A new Pi on the same session file, through the same env. Does it hold the messages of the first run, and does it know the task code? */
async function restartOnSessionFile(env: RemoteExecutionEnv, sessionFile: string, model: string, nonce: string, log: Log): Promise<void> {
	log("pi restart: starting pi on the same session file");
	const again = await startLoggedPi(env, sessionFile, model, log);
	log(`pi restart: process started pid=${again.pi.pid}`);
	command(again, { type: "get_messages" });
	const held = (await waitFor(again, 0, responseTo("get_messages"), 60))?.data?.messages ?? [];
	log(`pi restart on session file: path=${sessionFile} resumed=${JSON.stringify(held).includes(nonce)}`);
	log(`pi restart held ${held.length} messages`);
	command(again, { type: "prompt", message: "What was the task code in my first message? Answer with the code only." });
	await waitFor(again, 0, settled, 120);
	await logSteerCount(env, again, "restart");
	again.pi.stdin.end();
	await Promise.race([again.pi.exited.catch(() => 0), new Promise((resolve) => setTimeout(resolve, 15_000))]);
	again.pi.close();
}

/** Run the four steps, log each event, and return the exit code: 0 when the run verdict names `agent_settled`, a steer disposition, and a link drop outcome. */
async function runPiProbe(machine: Machine): Promise<number> {
	const lines: string[] = [];
	const log: Log = (text) => {
		const line = `${new Date().toISOString()} ${text}`;
		lines.push(line);
		console.log(line);
	};
	const model = process.env.PROBE_PI_MODEL ?? "glm-5.4";
	const mode = process.env.PROBE_DROP === "kill" ? "kill" : "stop";
	const env = remoteEnv(machine);
	const nonce = Math.random().toString(36).slice(2, 10);
	const sessionFile = `${REMOTE_CWD}/session-${nonce}.jsonl`;
	await env.createDir(REMOTE_CWD, { recursive: true }, BACKGROUND_CONTEXT);
	let version = "";
	await env.exec(["bash", "-c", ...PI_WRAPPER, "bash", "--version"], { onOutput: (text) => (version += text) }, BACKGROUND_CONTEXT);
	await env.exec(["sh", "-c", "pkill -x sleep; rm -rf scratch session-*.jsonl; mkdir scratch; for n in 1 2 3 4 5; do seq $n > scratch/f$n.txt; done"], undefined, BACKGROUND_CONTEXT);
	log(`probe started: machine=${machine.host} host-process-machine=${hostname()} pi=${version.trim()} provider=ollama model=${model} drop=${mode} session=${sessionFile}`);
	const run = await startLoggedPi(env, sessionFile, model, log);
	await promptAndSteer(env, run, nonce);
	await abortTurn(run);
	await dropLinkWhilePiWorks(run, machine, mode);
	await restartOnSessionFile(env, sessionFile, model, nonce, log);
	const runVerdict = judgeRpcRunLog(lines);
	log(`verdict: ${JSON.stringify(runVerdict)}`);
	return runVerdict.agentSettledSeen && runVerdict.steerDisposition !== "not_observed" && runVerdict.linkDropOutcome !== "not_observed" ? 0 : 1;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const machine = { host: process.env.PROBE_MACHINE ?? "lightning", user: process.env.PROBE_MACHINE_USER ?? "s_01k9xgh7h66t2p78ew1t90t100" };
	process.exitCode = await runPiProbe(machine);
	process.exit(process.exitCode);
}
