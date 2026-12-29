import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Slice 34, A GitHub link of a mapped repo is enough (ADR-0066): --config of web_page_host.ts. No team lead and no model call: the case
// either ends at the start of the host, or serves the page and is then killed.

const SCRIPT = join(import.meta.dirname, "web_page_host.ts");
const GOOD = "version: 1\nrepo_access:\n  acme/site: []\n";

let dir: string;
let jobs: string;
let repos: string;
let store: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "web-page-host-config-"));
	jobs = join(dir, "jobs");
	repos = join(dir, "repos");
	store = join(dir, "state", "store.sqlite");
	await Promise.all([jobs, repos, join(dir, "state"), join(dir, "jobs-other")].map((folder) => mkdir(folder)));
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

const folders = () => ["--vault-dir", "/home/lightning/vault", "--pi-path", "/home/lightning/pi", "--sandbox", "--jobs-root", jobs, "--agent-template", "/home/lightning/agent", "--nvm-dir", "/home/lightning/.nvm", "--repos-root", repos];

/** Run the entry until it serves the page or exits, then kill it. */
async function runEntry(args: string[], storeFile = store): Promise<{ serves: boolean; code: number | null; output: string }> {
	const child = spawn(process.execPath, [SCRIPT, "--store", storeFile, "--port", "0", ...args], { env: { ...process.env, OPENROUTER_API_KEY: "placeholder-key" }, stdio: ["ignore", "pipe", "pipe"] });
	let output = "";
	let serves = false;
	const read = (chunk: Buffer) => {
		output += chunk.toString();
		if (/\/#token=/.test(output)) {
			serves = true;
			child.kill("SIGKILL");
		}
	};
	child.stdout?.on("data", read);
	child.stderr?.on("data", read);
	const timer = setTimeout(() => child.kill("SIGKILL"), 20_000);
	const code = await new Promise<number | null>((resolve) => child.once("close", resolve));
	clearTimeout(timer);
	return { serves, code, output };
}

async function fileAt(path: string, text = GOOD): Promise<string> {
	await writeFile(path, text);
	return path;
}

function expectRefused(run: Awaited<ReturnType<typeof runEntry>>, named: string): void {
	expect(run.serves, run.output).toBe(false);
	expect(run.code).toBe(1);
	expect(run.output).toContain(named);
	expect(run.output).not.toMatch(/unknown option/i);
}

describe("web_page_host.ts --config", { timeout: 30_000 }, () => {
	it("starts with a config file that exists", async () => {
		const run = await runEntry(["--config", await fileAt(join(dir, "priority.yaml"))]);
		expect(run.serves, run.output).toBe(true);
	});

	it("starts with a bad config file: it grants nothing, and it stops no start", async () => {
		const run = await runEntry(["--config", await fileAt(join(dir, "priority.yaml"), "version: 9\n")]);
		expect(run.serves, run.output).toBe(true);
	});

	it("stops the start for a file that --config names and that does not exist", async () => {
		expectRefused(await runEntry(["--config", join(dir, "no-such-config.yaml")]), "no-such-config.yaml");
	});

	it.each(["jobs", "repos"])("refuses a config file inside the %s folder", async (folder) => {
		const file = await fileAt(join(dir, folder, "inside.yaml"));
		expectRefused(await runEntry([...folders(), "--config", file]), "inside.yaml");
	});

	it("refuses a path that reaches the jobs folder through `..`", async () => {
		await fileAt(join(jobs, "inside.yaml"));
		expectRefused(await runEntry([...folders(), "--config", `${dir}/state/../jobs/inside.yaml`]), "inside.yaml");
	});

	it("refuses a link that points into the jobs folder", async () => {
		const link = join(dir, "link.yaml");
		await symlink(await fileAt(join(jobs, "target.yaml")), link);
		expectRefused(await runEntry([...folders(), "--config", link]), "link.yaml");
	});

	it("refuses the default priority.yaml beside the store, when the store is inside the jobs folder", async () => {
		await fileAt(join(jobs, "priority.yaml"));
		expectRefused(await runEntry(folders(), join(jobs, "store.sqlite")), "priority.yaml");
	});

	it("takes a file in a folder whose name only starts as the jobs folder", async () => {
		const file = await fileAt(join(dir, "jobs-other", "priority.yaml"));
		const run = await runEntry([...folders(), "--config", file]);
		expect(run.serves, run.output).toBe(true);
	});
});
