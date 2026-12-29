import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Slice 26: the options of web_page_host.ts that turn the sandbox on are checked before anything starts, so no ssh and no model call runs here.
// `--sandbox` needs --vault-dir and --jobs-root. Openrig slice 9: --team-leads ssh: needs --sandbox. --jobs-root, --agent-template, --nvm-dir, and each --sandbox-ro are absolute paths on the machine of the team leads.

const SCRIPT = join(import.meta.dirname, "web_page_host.ts");

let dir: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "web-page-host-sandbox-"));
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

const GOOD = ["--team-leads", "ssh:no-machine.invalid", "--vault-dir", "/home/lightning/vault", "--pi-path", "/home/lightning/pi", "--sandbox", "--jobs-root", "/teamspace/jobs", "--agent-template", "/home/lightning/agent", "--nvm-dir", "/home/lightning/.nvm", "--sandbox-ro", "/home/lightning/pi-cli"];

/** Run the entry with `args`, and give its exit code and its output. It must exit by itself: a host that goes on to start a team lead machine is killed after 20 seconds. */
async function runEntry(args: string[]): Promise<{ code: number | null; output: string }> {
	const child = spawn(process.execPath, [SCRIPT, "--store", join(dir, "store.sqlite"), "--port", "0", ...args], { env: { ...process.env, OLLAMA_API_KEY: "placeholder-key" }, stdio: ["ignore", "pipe", "pipe"] });
	let output = "";
	child.stdout?.on("data", (chunk: Buffer) => (output += chunk.toString()));
	child.stderr?.on("data", (chunk: Buffer) => (output += chunk.toString()));
	const timer = setTimeout(() => child.kill("SIGKILL"), 20_000);
	const code = await new Promise<number | null>((resolve) => child.once("exit", resolve));
	clearTimeout(timer);
	return { code, output };
}

const without = (args: string[], option: string): string[] => {
	const at = args.indexOf(option);
	const next = args[at + 1];
	return args.filter((_, index) => index !== at && !(index === at + 1 && next !== undefined && !next.startsWith("--")));
};

describe("web_page_host.ts sandbox options", { timeout: 30_000 }, () => {
	it.each([
		["with every other sandbox option", without(GOOD, "--sandbox")],
		["with no other option", ["--team-leads", "ssh:no-machine.invalid"]],
	])("refuses --team-leads ssh: with no --sandbox, %s, and says why", async (_name, args) => {
		const { code, output } = await runEntry(args);
		expect(code).toBe(1);
		expect(output).toMatch(/--team-leads[^\n]*ssh[^\n]*--sandbox/);
	});

	it("does not refuse --team-leads ssh: for the sandbox when --sandbox is there", async () => {
		const { output } = await runEntry(GOOD);
		expect(output).not.toMatch(/--team-leads|--sandbox/);
	});

	it("refuses --jobs-root that is not an absolute path", async () => {
		const { code, output } = await runEntry([...without(GOOD, "--jobs-root"), "--jobs-root", "jobs/relative"]);
		expect(code).toBe(1);
		expect(output).toMatch(/--jobs-root[^\n]*absolute/);
	});

	it("refuses --sandbox with no --jobs-root: a shared folder would show one team lead to another", async () => {
		const { code, output } = await runEntry(without(GOOD, "--jobs-root"));
		expect(code).toBe(1);
		expect(output).toMatch(/--sandbox[^\n]*--jobs-root/);
	});

	it("refuses --sandbox with no --vault-dir", async () => {
		const { code, output } = await runEntry(without(without(GOOD, "--vault-dir"), "--pi-path"));
		expect(code).toBe(1);
		expect(output).toMatch(/--sandbox[^\n]*--vault-dir/);
	});

	it("refuses --sandbox with no --agent-template or no --nvm-dir", async () => {
		for (const option of ["--agent-template", "--nvm-dir"]) {
			const { code, output } = await runEntry(without(GOOD, option));
			expect(code, option).toBe(1);
			expect(output, option).toMatch(new RegExp(`--sandbox[^\\n]*${option}`));
		}
	});

	it("refuses an --agent-template, --nvm-dir, or --sandbox-ro that is not an absolute path", async () => {
		for (const option of ["--agent-template", "--nvm-dir", "--sandbox-ro"]) {
			const { code, output } = await runEntry([...without(GOOD, option), option, "relative/path"]);
			expect(code, option).toBe(1);
			expect(output, option).toMatch(new RegExp(`${option}[^\\n]*absolute`));
		}
	});

	it("refuses --repos-root with no --sandbox: git runs only inside a sandbox", async () => {
		const { code, output } = await runEntry([...without(GOOD, "--sandbox"), "--repos-root", "/teamspace/repos"]);
		expect(code).toBe(1);
		expect(output).toMatch(/--repos-root[^\n]*--sandbox/);
	});

	it("refuses a --repos-root that is not an absolute path", async () => {
		const { code, output } = await runEntry([...GOOD, "--repos-root", "repos/relative"]);
		expect(code).toBe(1);
		expect(output).toMatch(/--repos-root[^\n]*absolute/);
	});
});
