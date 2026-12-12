// The link drop step of the remote tools probe, and the verdict that reads the run log.
// `checkLinkDrop` starts `sleep 60` on the second machine through pi-env, drops the link, and reads the sleep over a fresh ssh.
// A fresh ssh does not use pi-env, so the daemon cannot hide the answer.
import { execFileSync, spawn } from "node:child_process";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { RemoteExecutionEnv } from "@earendil-works/pi-env";

/** What a run of the probe shows, as `judgeRunLog` reads it from the run log. */
export type RunVerdict = {
	shellToolRan: boolean;
	fileEdited: boolean;
	linkDropOutcome: "killed" | "survived" | "not_observed";
	/** The seconds after the link drop at which the check read the remote `sleep 60`. It is null when the outcome is not_observed. */
	linkDropSeconds: number | null;
};

const SHELL_LINE = /^\S+ shell tool result: exit=(\d+)(?: stdout=|$)/;
const EDIT_LINE = /^\S+ file edit read back: path=.* matches=(true|false)$/;
const DROP_LINE = /^\S+ link drop: /;
const SLEEP_LINE = /^\S+ remote sleep after link drop: (gone|still running) after (\d+(?:\.\d+)?) s$/;

/** Read the lines of one probe run. A line that the grammar of `run.md` does not name is ignored. */
export function judgeRunLog(lines: string[]): RunVerdict {
	let shellToolRan = false;
	let fileEdited = false;
	let dropped = false;
	let linkDropOutcome: RunVerdict["linkDropOutcome"] = "not_observed";
	let linkDropSeconds: number | null = null;
	for (const line of lines) {
		if (SHELL_LINE.exec(line)?.[1] === "0") shellToolRan = true;
		if (EDIT_LINE.exec(line)?.[1] === "true") fileEdited = true;
		if (DROP_LINE.test(line)) dropped = true;
		const sleep = SLEEP_LINE.exec(line);
		if (dropped && sleep !== null && linkDropOutcome === "not_observed") {
			linkDropOutcome = sleep[1] === "gone" ? "killed" : "survived";
			linkDropSeconds = Number(sleep[2]);
		}
	}
	return { shellToolRan, fileEdited, linkDropOutcome, linkDropSeconds };
}

/** `kill`: the ssh child dies, and the daemon sees its stdin end. `stop`: the ssh child freezes, so the link goes silent and nothing closes. */
export type DropMode = "kill" | "stop";

/** The one ssh process that carries the pi-env daemon of the second machine `machineName`. A pi-env deploy step runs its own ssh, but that one has ended by now. */
export function transportPid(machineName: string): number {
	const listing = execFileSync("ps", ["-axo", "pid=,command="], { encoding: "utf8" });
	const pids = listing
		.split("\n")
		.filter((line) => /\bssh\b/.test(line) && line.includes(`HostKeyAlias=pi-env-${machineName}`) && line.includes(" serve --token "))
		.map((line) => Number(line.trim().split(/\s+/)[0]));
	if (pids.length !== 1 || pids[0] === undefined) throw new Error(`expected one pi-env ssh process for ${machineName}, found ${pids.length}`);
	return pids[0];
}

/** What the fresh ssh reads on the second machine. `ready` settles when it is connected, and `result` when it has seen the process gone or the cap. With `comm`, a pid that runs another program counts as gone. */
export function watchRemoteProcess(machineName: string, pid: number, capSeconds: number, comm?: string): { ready: Promise<void>; result: Promise<"gone" | "still">; stop(): void } {
	const alive = comm === undefined ? `[ -d /proc/${pid} ]` : `[ "$(cat /proc/${pid}/comm 2>/dev/null)" = ${comm} ]`;
	const script = `echo watching; i=0; while [ $i -lt ${capSeconds * 5} ]; do ${alive} || { echo gone; exit 0; }; sleep 0.2; i=$((i+1)); done; echo still`;
	const child = spawn("ssh", ["-o", "BatchMode=yes", machineName, script], { stdio: ["ignore", "pipe", "pipe"] });
	let output = "";
	const ready = new Promise<void>((resolve, reject) => {
		child.stdout.on("data", (chunk: Buffer) => {
			output += chunk.toString();
			if (output.includes("watching")) resolve();
		});
		child.once("close", () => reject(new Error(`the watching ssh ended before it connected: ${output.trim()}`)));
	});
	const result = new Promise<"gone" | "still">((resolve, reject) => {
		child.once("close", () => {
			const answer = output.includes("gone") ? "gone" : output.includes("still") ? "still" : undefined;
			if (answer === undefined) reject(new Error(`the watching ssh gave no answer: ${output.trim()}`));
			else resolve(answer);
		});
	});
	void ready.catch(() => undefined); // a failed start rejects both promises; the caller awaits `ready` first
	void result.catch(() => undefined);
	return { ready, result, stop: () => child.kill() };
}

async function waitForPid(env: RemoteExecutionEnv, pidFile: string): Promise<number> {
	for (let attempt = 0; attempt < 100; attempt += 1) {
		const read = await env.readTextFile(pidFile, BACKGROUND_CONTEXT);
		if (read.ok && /^\d+$/.test(read.value.trim())) return Number(read.value.trim());
		await new Promise((resolve) => setTimeout(resolve, 200));
	}
	throw new Error(`no pid file ${pidFile} on the second machine`);
}

/**
 * Start `sleep 60` through `env`, drop the link, and log what the sleep does. Logs `link drop: <how>` and `remote sleep after link drop: ...`.
 * After the drop it runs one more command through `env`, which shows that the next request starts a new daemon.
 */
export async function checkLinkDrop(opts: { env: RemoteExecutionEnv; machineName: string; mode: DropMode; log: (text: string) => void; capSeconds?: number }): Promise<void> {
	const { env, machineName, mode, log } = opts;
	const pidFile = `${env.cwd}/sleep.pid`;
	const sleeping = env.exec(["sh", "-c", `echo $$ > ${pidFile}; exec sleep 60`], undefined, BACKGROUND_CONTEXT);
	const pid = await waitForPid(env, pidFile);
	log(`remote sleep started through pi-env: pid=${pid}`);
	const watcher = watchRemoteProcess(machineName, pid, opts.capSeconds ?? 45, "sleep");
	await watcher.ready;
	const ssh = transportPid(machineName);
	const droppedAt = Date.now();
	process.kill(ssh, mode === "kill" ? "SIGKILL" : "SIGSTOP");
	log(`link drop: ${mode === "kill" ? "killed" : "froze (SIGSTOP)"} the pi-env ssh process pid ${ssh} while sleep 60 ran`);
	const state = await watcher.result.catch((error: unknown) => {
		watcher.stop();
		throw error;
	});
	const seconds = ((Date.now() - droppedAt) / 1000).toFixed(1);
	log(`remote sleep after link drop: ${state === "gone" ? "gone" : "still running"} after ${seconds} s`);
	if (mode === "stop") process.kill(ssh, "SIGKILL");
	const ended = await sleeping;
	log(`sleep exec through pi-env ended: ${ended.ok ? `exit=${ended.value.exitCode}` : `error=${ended.error.code}`}`);
	let output = "";
	const again = await env.exec("echo back", { onOutput: (text) => (output += text) }, BACKGROUND_CONTEXT);
	log(`next command through pi-env after the drop: ${again.ok ? `exit=${again.value.exitCode} stdout=${output.trim()}` : `error=${again.error.code}`}`);
}
