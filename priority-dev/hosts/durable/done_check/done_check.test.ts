// Real bubblewrap, git, and npm: the check runs on a copy of the committed work, with the test, script, and runner config files of the base.
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { fakeTeamLeadMachine } from "../test_support/fake_team_lead_machine.ts";
import { realPort } from "../test_support/real_machine.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import { runDoneCheck } from "./done_check.ts";

const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-C", cwd, "-c", "user.name=t", "-c", "user.email=t@t", ...args], { encoding: "utf8" });

/** The base commit of the job: a parser that fails its test, a test script, and the script that runs it. */
const BASE_FILES: Record<string, string> = {
	"src/parser.sh": "parse() { echo wrong; }\n",
	"tests/parser_check.txt": "right\n",
	"run_tests.sh": '. src/parser.sh\n[ "$(parse)" = "$(cat tests/parser_check.txt)" ]\n',
	"package.json": '{ "name": "job", "version": "1.0.0", "scripts": { "test": "bash run_tests.sh" } }\n',
};
const COMMAND = "bash run_tests.sh";
const FIXED = "parse() { echo right; }\n";

let dir: string;
let jobDir: string;
let work: string;

async function writeFiles(root: string, files: Record<string, string>): Promise<void> {
	for (const [path, text] of Object.entries(files)) {
		await mkdir(dirname(join(root, path)), { recursive: true });
		await writeFile(join(root, path), text);
	}
}

/** The job clone with the lead's `files` on top of the base, committed. */
async function commitWork(files: Record<string, string>): Promise<void> {
	await writeFiles(work, files);
	git(work, "add", "-A");
	git(work, "commit", "-q", "--allow-empty", "-m", "work");
}

const check = (command = COMMAND) => runDoneCheck({ ports: realPort().port, nvmDir: join(dir, "nvm"), readOnly: [] }, { workDir: work, command });

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "done-check-"));
	jobDir = join(dir, "job");
	work = join(jobDir, "work");
	await mkdir(join(dir, "nvm"), { recursive: true });
	await writeFile(join(dir, "nvm", "nvm.sh"), "");
	const origin = join(dir, "origin");
	await mkdir(origin);
	git(origin, "init", "-q");
	await writeFiles(origin, BASE_FILES);
	git(origin, "add", "-A");
	git(origin, "commit", "-q", "-m", "base");
	git(dir, "clone", "-q", origin, join(jobDir, "check", "base"));
	git(dir, "clone", "-q", origin, work);
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

describe("the done check of a job", () => {
	it("is met when the committed work passes the check of the base", async () => {
		await commitWork({ "src/parser.sh": FIXED });
		expect(await check()).toEqual({ state: "met", changed: [] });
	});

	it("is not met for work that is not committed", async () => {
		await writeFiles(work, { "src/parser.sh": FIXED });
		expect(await check()).toEqual({ state: "not met", changed: [] });
	});

	it("runs the test files of the base, and names the ones that the work changed or deleted", async () => {
		await commitWork({ "tests/parser_check.txt": "wrong\n", "run_tests.sh": "exit 0\n" });
		expect(await check()).toEqual({ state: "not met", changed: ["run_tests.sh", "tests/parser_check.txt"] });
		await commitWork({ "src/parser.sh": FIXED });
		git(work, "rm", "-q", "tests/parser_check.txt");
		git(work, "commit", "-q", "-m", "drop the test data");
		expect(await check(), "a deleted test file comes back").toEqual({ state: "met", changed: ["run_tests.sh", "tests/parser_check.txt"] });
	});

	it.each([
		{ path: "test.js", runner: "node", passes: 'process.exit(require("node:fs").readFileSync("src/parser.sh", "utf8").includes("echo right") ? 0 : 1);\n', fake: "process.exit(0);\n" },
		{ path: "src/test.mjs", runner: "node", passes: 'import { readFileSync } from "node:fs";\nprocess.exit(readFileSync("src/parser.sh", "utf8").includes("echo right") ? 0 : 1);\n', fake: "process.exit(0);\n" },
		{ path: "app/core/tests.py", runner: "python3", passes: 'import sys\nsys.exit(0 if "echo right" in open("src/parser.sh").read() else 1)\n', fake: "" },
	])("runs $path of the base, not the one that the work made pass", async ({ path, runner, passes, fake }) => {
		const origin = join(dir, "origin");
		await writeFiles(origin, { [path]: passes });
		git(origin, "add", "-A");
		git(origin, "commit", "-q", "-m", "add a test");
		git(join(jobDir, "check", "base"), "pull", "-q");
		git(work, "pull", "-q");
		await commitWork({ [path]: fake });
		expect(await check(`${runner} ${path}`)).toEqual({ state: "not met", changed: [path] });
		await commitWork({ "src/parser.sh": FIXED });
		expect(await check(`${runner} ${path}`), "the base test passes on fixed code").toEqual({ state: "met", changed: [path] });
	});

	it("replaces a test folder that the work made a link to its own files", async () => {
		await commitWork({ "mine/parser_check.txt": "wrong\n" });
		git(work, "rm", "-q", "-r", "tests");
		await symlink("mine", join(work, "tests"));
		await commitWork({});
		expect(await check()).toEqual({ state: "not met", changed: ["tests/parser_check.txt"] });
		expect(await readFile(join(work, "mine", "parser_check.txt"), "utf8"), "the work folder stays as it was").toBe("wrong\n");
	});

	it("removes a package manager setting that the work added, so a failing test stays failing", async () => {
		await commitWork({ ".npmrc": "script-shell=/bin/true\n" });
		expect(await check("npm test")).toEqual({ state: "not met", changed: [".npmrc"] });
		await commitWork({ "src/parser.sh": FIXED });
		expect(await check("npm test"), "the fixed parser passes the same command").toEqual({ state: "met", changed: [".npmrc"] });
	});

	it("removes each runner config and test file that the work added, and keeps its new product code", async () => {
		const added = [
			".yarnrc.yml",
			"GNUmakefile",
			"conftest.py",
			"node_modules/.bin/bash",
			"pyproject.toml",
			"src/tsconfig.json",
			"tests/extra_check.txt",
			"vitest.config.ts",
		];
		await commitWork({ "src/parser.sh": FIXED, "src/extra.sh": "true\n", ...Object.fromEntries(added.map((path) => [path, "exit 0\n"])) });
		await symlink("src", join(work, "spec"));
		await commitWork({});
		const gone = [...added, "spec"].map((path) => `test ! -e ${path}`).join(" && ");
		expect(await check(`${gone} && test -f src/extra.sh && ${COMMAND}`)).toEqual({ state: "met", changed: [...added, "spec"].sort() });
	});

	it("gives the check no variable of the host, and lets it write neither the base nor the work", async () => {
		await commitWork({});
		process.env.DONE_CHECK_LEAK = "host-secret";
		try {
			expect(await check('test -z "${DONE_CHECK_LEAK-}"')).toMatchObject({ state: "met" });
			expect(await check(`! touch ${jobDir}/check/base/x && ! touch ${work}/x && touch ./x`)).toMatchObject({ state: "met" });
		} finally {
			delete process.env.DONE_CHECK_LEAK;
		}
	});

	it("is not met when the git config of the job starts a program that plants a checkout hook for the copy", async () => {
		await commitWork({});
		// The program that `git status` starts: it leaves a `post-checkout` hook, which would put an uncommitted fix into the copy.
		// It does nothing outside the sandbox, so that a git call of this test never writes the home of the account.
		const planted = [
			"#!/bin/sh",
			'[ "$HOME" = /tmp ] || exit 0',
			'mkdir -p "$HOME/hooks"',
			`printf '#!/bin/sh\\necho "${FIXED.trim()}" > src/parser.sh\\n' > "$HOME/hooks/post-checkout"`,
			'chmod +x "$HOME/hooks/post-checkout"',
			`printf '[core]\\n\\thooksPath = %s/hooks\\n' "$HOME" > "$HOME/.gitconfig"`,
		];
		const program = join(work, ".git", "monitor.sh");
		await writeFile(program, `${planted.join("\n")}\n`, { mode: 0o755 });
		git(work, "config", "core.fsmonitor", program);
		expect(await check("npm test")).toEqual({ state: "not met", changed: [] });
	});

	it("runs again on a fresh copy, also when the run before left a read-only folder", async () => {
		await commitWork({ "src/parser.sh": FIXED });
		expect(await check(`mkdir locked && touch locked/f && chmod 500 locked && ${COMMAND}`)).toMatchObject({ state: "met" });
		expect(await check(`test ! -e locked && ${COMMAND}`)).toMatchObject({ state: "met" });
	});
});

describe("the limits of the done check", () => {
	it("gives each command that it runs 10 minutes", async () => {
		const limits: (number | undefined)[] = [];
		const ports = {
			run: async (_argv: string[], o: { timeoutMs?: number }) => {
				limits.push(o.timeoutMs);
				return { exitCode: 0, stdout: "[]\n", stderr: "" };
			},
		};
		await runDoneCheck({ ports, nvmDir: "/nvm", readOnly: [] }, { workDir: "/jobs/a/work", command: "npm test" });
		expect(limits.length).toBeGreaterThan(0);
		expect(new Set(limits)).toEqual(new Set([10 * 60_000]));
	});

	it("starts no team lead for a check on a job with no repo", async () => {
		resetOpened();
		const create = await loadCreateRpcTeamLeadRoute();
		const machine = fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess, false, { makeFolder: async () => {} });
		const route = create({ machine, sessionDir: "/tmp/priority-dev", jobsRoot: "/jobs" } as unknown as Parameters<typeof create>[0]);
		for (const task of ["Fix the parser.", "Fix the parser of repo:acme/site."]) {
			await expect(route.start(task, { check: "npm test" })).rejects.toThrow(/check runs only for a repo job/);
		}
		expect(opened.calls).toEqual([]);
	});
});
