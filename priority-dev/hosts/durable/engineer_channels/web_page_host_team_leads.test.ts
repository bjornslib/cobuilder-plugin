import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Slice 33: --team-leads names the machine of the team leads. `local` runs them on this machine and needs --sandbox; `lightning` is gone; `ssh:<host>` names an ssh machine.
// Nothing here reaches a machine: the cases stop at flag parsing, or at the error that the flags raise.

const SCRIPT = join(import.meta.dirname, "web_page_host.ts");

let dir: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "web-page-host-team-leads-"));
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

/** Run the entry with `args`, and give its exit code and its output. A host that is still running after 20 seconds is killed. */
async function runEntry(args: string[]): Promise<{ code: number | null; output: string }> {
	const child = spawn(process.execPath, [SCRIPT, "--store", join(dir, "store.sqlite"), "--port", "0", ...args], { env: { ...process.env, OLLAMA_API_KEY: "placeholder-key", PROBE_MACHINE: "no-machine.invalid" }, stdio: ["ignore", "pipe", "pipe"] });
	let output = "";
	child.stdout?.on("data", (chunk: Buffer) => (output += chunk.toString()));
	child.stderr?.on("data", (chunk: Buffer) => (output += chunk.toString()));
	const timer = setTimeout(() => child.kill("SIGKILL"), 20_000);
	const { promise, resolve } = Promise.withResolvers<number | null>();
	child.once("exit", resolve);
	const code = await promise;
	clearTimeout(timer);
	return { code, output };
}

describe("web_page_host.ts --team-leads", { timeout: 30_000 }, () => {
	it("refuses --team-leads local with no --sandbox, and the error names --sandbox", async () => {
		const { code, output } = await runEntry(["--team-leads", "local"]);
		expect(code).toBe(1);
		expect(output).toMatch(/--sandbox/);
	});

	it("refuses --team-leads lightning: the lightning value is gone", async () => {
		const { code, output } = await runEntry(["--team-leads", "lightning"]);
		expect(code).toBe(1);
		expect(output).toMatch(/--team-leads[^\n]*lightning/);
	});

	it("accepts --team-leads ssh:<host> at flag parsing", async () => {
		// Openrig slice 9: ssh: needs --sandbox, so the refusal is that one and not one of the value.
		const { code, output } = await runEntry(["--team-leads", "ssh:no-machine.invalid"]);
		expect(code).toBe(1);
		expect(output).not.toMatch(/--team-leads must be/);
	});

	it("refuses a relative --home, and the error names --home", async () => {
		const { code, output } = await runEntry(["--team-leads", "ssh:no-machine.invalid", "--home", "relative/dir"]);
		expect(code).toBe(1);
		expect(output).toMatch(/--home/);
	});
});
