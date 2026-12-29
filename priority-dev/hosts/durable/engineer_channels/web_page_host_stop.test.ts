import { type ChildProcess, spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { describe, expect, it, onTestFinished } from "vitest";
import { openSandboxFixture } from "../test_support/sandbox_launch_fixture.ts";

// openrig-borrowings slice 13, the wiring: a stop of the real host ends its team lead. bwrap is a fake, so it runs on any machine.

const SCRIPT = join(import.meta.dirname, "web_page_host.ts");

/** A lead that leaves a process in a session of its own, and takes a second to end after its input ends. */
const LEAD_PROGRAM = `#!/bin/sh
left=$("${process.execPath}" -e 'const c=require("node:child_process").spawn("sleep",["60"],{detached:true,stdio:"ignore"});c.unref();console.log(c.pid)')
echo "started $PRIORITY_TEAM_LEAD $left" >> "$HOME/lead.log"
while read -r line; do :; done
sleep 1
echo clean >> "$HOME/lead.log"
`;

async function until<T>(what: string, read: () => Promise<T | undefined> | T | undefined): Promise<T> {
	for (let i = 0; i < 600; i++) {
		const value = await read();
		if (value !== undefined) return value;
		await pause(50);
	}
	throw new Error(`no ${what}`);
}

function alive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

/** The real host with one team lead whose program is `LEAD_PROGRAM`. */
async function startHost() {
	const f = await openSandboxFixture();
	await writeFile(f.piPath, LEAD_PROGRAM);
	const jobs = join(f.dir, "jobs");
	const args = ["--store", join(f.dir, "store.sqlite"), "--port", "0", "--team-leads", "local", "--sandbox", "--jobs-root", jobs, "--vault-dir", f.vaultDir, "--env-file", f.envFile, "--pi-path", f.piPath, "--agent-template", f.template, "--nvm-dir", f.nvmDir, "--team-lead-task", "Fix the reader"];
	const env = { PATH: `${join(f.dir, "bin")}:${process.env.PATH}`, HOME: f.home, OPENROUTER_API_KEY: "placeholder-key" };
	const host: ChildProcess = spawn(process.execPath, [SCRIPT, ...args], { env, stdio: ["ignore", "pipe", "pipe"] });
	let output = "";
	host.stdout!.on("data", (chunk: Buffer) => (output += chunk));
	host.stderr!.on("data", (chunk: Buffer) => (output += chunk));
	const exited = new Promise<number | null>((resolve) => host.once("exit", resolve));
	let left: number | undefined;
	onTestFinished(async () => {
		host.kill("SIGKILL");
		await exited;
		if (left !== undefined && alive(left)) process.kill(left, "SIGKILL");
		await f.close();
	});
	const childId = await until("team lead", () => /team lead started: (\S+)/.exec(output)?.[1]);
	const log = () => readFile(join(jobs, childId, "work", "lead.log"), "utf8").catch(() => "");
	const [, mark, pid] = await until("start of the lead", async () => /^started (\S*) (\d+)$/m.exec(await log()) ?? undefined);
	left = Number(pid);
	return { host, exited, childId, mark, left, log, output: () => output };
}

describe("a stop of web_page_host.ts", { timeout: 60_000 }, () => {
	it("marks its team lead, and ends only after the lead has ended by itself", async () => {
		const h = await startHost();
		expect(h.mark).toBe(h.childId);
		h.host.kill("SIGTERM");
		expect(await h.exited, h.output()).toBe(0);
		expect(await h.log()).toContain("clean");
	});

	// /proc exists only on Linux.
	it.runIf(process.platform === "linux")("leaves no process of its team lead", async () => {
		const h = await startHost();
		h.host.kill("SIGTERM");
		await h.exited;
		await until("end of the process that the lead left", () => (alive(h.left) ? undefined : true));
	});
});
