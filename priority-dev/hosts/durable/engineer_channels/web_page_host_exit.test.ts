import { type ChildProcess, spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { describe, expect, it, onTestFinished } from "vitest";
import { openSandboxFixture } from "../test_support/sandbox_launch_fixture.ts";

// openrig-borrowings slice 22, the wiring: the real host with its real 30 second wait. bwrap is a fake, so it runs on any machine.

const SCRIPT = join(import.meta.dirname, "web_page_host.ts");
const LEAD_PROGRAM = `#!/bin/sh
echo "started $$" >> "$HOME/lead.log"
while read -r line; do :; done
`;
const TOKEN = "exit-host-token-5e1b";

async function until<T>(what: string, read: () => Promise<T | undefined> | T | undefined): Promise<T> {
	for (let i = 0; i < 600; i++) {
		const value = await read();
		if (value !== undefined) return value;
		await pause(50);
	}
	throw new Error(`no ${what}`);
}

async function setup() {
	const f = await openSandboxFixture();
	await writeFile(f.piPath, LEAD_PROGRAM);
	const hosts: ChildProcess[] = [];
	onTestFinished(async () => {
		for (const host of hosts) host.kill("SIGKILL");
		await f.close();
	});
	const jobs = join(f.dir, "jobs");
	const args = ["--store", join(f.dir, "store.sqlite"), "--port", "0", "--team-leads", "local", "--sandbox", "--jobs-root", jobs, "--vault-dir", f.vaultDir, "--env-file", f.envFile, "--pi-path", f.piPath, "--agent-template", f.template, "--nvm-dir", f.nvmDir];
	const env = { PATH: `${join(f.dir, "bin")}:${process.env.PATH}`, HOME: f.home, OPENROUTER_API_KEY: "placeholder-key", WEB_PAGE_TOKEN: TOKEN };
	const start = async (task?: string) => {
		const host = spawn(process.execPath, [SCRIPT, ...args, ...(task === undefined ? [] : ["--team-lead-task", task])], { env, stdio: ["ignore", "pipe", "pipe"] });
		hosts.push(host);
		let output = "";
		host.stdout!.on("data", (chunk: Buffer) => (output += chunk));
		host.stderr!.on("data", (chunk: Buffer) => (output += chunk));
		const exited = new Promise<number | null>((resolve) => host.once("exit", resolve));
		const url = await until("page", () => /Open the web page: (\S+?)#/.exec(output)?.[1]);
		const items = async () => ((await (await fetch(new URL("/api/state", url), { headers: { authorization: `Bearer ${TOKEN}` } })).json()) as { attention: { kind?: string; childId?: string }[] }).attention;
		return { host, exited, items, output: () => output };
	};
	/** The id and the program pid of the lead that `output` names. */
	const leadOf = async (output: () => string) => {
		const childId = await until("team lead", () => /team lead started: (\S+)/.exec(output())?.[1]);
		const pid = await until("lead program", async () => /^started (\d+)$/m.exec(await readFile(join(jobs, childId, "work", "lead.log"), "utf8").catch(() => ""))?.[1]);
		return { childId, pid: Number(pid) };
	};
	return { start, leadOf };
}

describe("web_page_host.ts and a team lead that ends", { timeout: 150_000 }, () => {
	it("shows one item for a lead that is killed", async () => {
		const s = await setup();
		const h = await s.start("Fix the reader");
		const lead = await s.leadOf(h.output);
		process.kill(lead.pid, "SIGKILL");
		await pause(20_000);
		expect(await h.items()).toEqual([]);
		await pause(16_000);
		expect((await h.items()).map((item) => [item.kind, item.childId]), h.output()).toEqual([["process-exit", lead.childId]]);
	});

	it("shows none when the lead ends and the host then stops, also after the next start", async () => {
		const s = await setup();
		const first = await s.start("Fix the reader");
		const lead = await s.leadOf(first.output);
		process.kill(lead.pid, "SIGKILL");
		await pause(2_000);
		first.host.kill("SIGTERM");
		expect(await first.exited, first.output()).toBe(0);
		// The control: a lead of the second run that is killed gives its item in the same wait, and the lead of the first run gives none.
		const second = await s.start("Fix the writer");
		const next = await s.leadOf(second.output);
		process.kill(next.pid, "SIGKILL");
		await pause(36_000);
		expect((await second.items()).map((item) => item.childId), second.output()).toEqual([next.childId]);
	});
});
