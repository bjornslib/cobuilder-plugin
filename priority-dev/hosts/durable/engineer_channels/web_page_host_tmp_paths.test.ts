import { spawn } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Openrig slice 15, Job files survive a machine restart: /tmp does not survive a studio stop, and /tmp of a sandboxed team lead is its own
// job folder. So web_page_host.ts warns for a folder option whose path is under /tmp. It only warns: the host goes on. Here it goes on to
// the machine of the team leads, whose name resolves nowhere, so the run ends at once and no ssh session or model call happens.

const SCRIPT = join(import.meta.dirname, "web_page_host.ts");
const MACHINE = "no-machine.invalid";

// The host ends before it opens the store, so the file need not exist. It is outside /tmp on every system (tmpdir() is /tmp on Linux).
const STORE = "/teamspace/host/store.sqlite";

const GOOD: Record<string, string> = {
	"--team-leads": `ssh:${MACHINE}`,
	"--vault-dir": "/home/lightning/vault",
	"--pi-path": "/home/lightning/pi",
	"--jobs-root": "/teamspace/jobs",
	"--repos-root": "/teamspace/repos",
	"--agent-template": "/home/lightning/agent",
	"--nvm-dir": "/home/lightning/.nvm",
	"--sandbox-ro": "/home/lightning/pi-cli",
	"--home": "/home/lightning/priority-dev",
};

/** Run the entry with the good options, `changed` in place of some, and give its output. It ends by itself; it is killed after 20 seconds. */
async function outputWith(changed: Record<string, string> = {}, store = STORE, cwd?: string): Promise<string> {
	const args = ["--sandbox", ...Object.entries({ ...GOOD, ...changed }).flat()];
	const child = spawn(process.execPath, [SCRIPT, "--store", store, "--port", "0", ...args], { cwd, env: { ...process.env, OLLAMA_API_KEY: "placeholder-key" }, stdio: ["ignore", "pipe", "pipe"] });
	let output = "";
	child.stdout?.on("data", (chunk: Buffer) => (output += chunk.toString()));
	child.stderr?.on("data", (chunk: Buffer) => (output += chunk.toString()));
	const timer = setTimeout(() => child.kill("SIGKILL"), 20_000);
	await new Promise((resolve) => child.once("close", resolve));
	clearTimeout(timer);
	return output;
}

const warningsFor = (output: string, option: string, path: string) => output.split("\n").filter((line) => line.includes(option) && line.includes(path));

describe("web_page_host.ts, a folder under /tmp", { timeout: 30_000 }, () => {
	it.each(["--jobs-root", "--repos-root", "--agent-template", "--nvm-dir", "--sandbox-ro", "--home"])("warns for %s under /tmp, names the option and the path, and goes on", async (option) => {
		const output = await outputWith({ [option]: "/tmp/priority-dev/kept" });
		expect(warningsFor(output, option, "/tmp/priority-dev/kept")).toHaveLength(1);
		expect(output, "the host went on to the machine of the team leads").toContain(MACHINE);
	});

	it("warns for /tmp itself", async () => {
		const output = await outputWith({ "--jobs-root": "/tmp" });
		expect(warningsFor(output, "--jobs-root", "/tmp")).toHaveLength(1);
	});

	it.each([
		["an absolute path", "/tmp/priority-dev/store.sqlite", undefined],
		["a relative path that resolves under /tmp", "tmp/priority-dev/store.sqlite", "/"],
	])("warns for --store with %s, and goes on", async (_name, store, cwd) => {
		const output = await outputWith({}, store, cwd);
		expect(warningsFor(output, "--store", "/tmp/priority-dev/store.sqlite")).toHaveLength(1);
		expect(output, "the host went on to the machine of the team leads").toContain(MACHINE);
	});

	it.each([
		["an absolute path", STORE, undefined],
		["a relative path", "teamspace/tmp/store.sqlite", "/"],
	])("says nothing for a --store outside /tmp given as %s", async (_name, store, cwd) => {
		const output = await outputWith({}, store, cwd);
		expect(output).toContain(MACHINE);
		expect(output).not.toContain("--store");
	});

	it.each([
		["a folder outside /tmp", "/teamspace/jobs"],
		["a folder whose name only starts with tmp", "/tmpfs-studio/jobs"],
		["a tmp folder below another folder", "/teamspace/tmp/jobs"],
	])("says nothing for %s", async (_name, path) => {
		const output = await outputWith({ "--jobs-root": path });
		expect(output).toContain(MACHINE);
		expect(output).not.toContain("--jobs-root");
		expect(output).not.toContain(path);
	});
});
