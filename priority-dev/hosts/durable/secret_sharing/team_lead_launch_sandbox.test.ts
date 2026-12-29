import { execFile } from "node:child_process";
import { lstat, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isInside, parseBwrap, SYSTEM_FOLDERS } from "../test_support/bwrap_argv.ts";
import { gitArgv } from "./team_lead_launch.ts";
import { KEY, openSandboxFixture, OTHER, SECRET_A, SECRET_B, type SandboxFixture } from "../test_support/sandbox_launch_fixture.ts";
import { loadSandboxedInspectorArgv, loadSandboxedTeamLeadArgv, loadTeamLeadAgentDir } from "../test_support/team_lead_sandbox_modules.ts";

// Slice 26, A team lead with every tool in its own folder: the narrowed launch with a sandbox setting. The tests run the real script of teamLeadArgv and
// inspectorArgv with a real bash, a fake `bwrap` that records its arguments and then runs the command with no isolation, and a fake `pi`. They check the effect:
// which folders bubblewrap binds, what pi sees, and that no value reaches an argv.

let f: SandboxFixture;

beforeEach(async () => {
	f = await openSandboxFixture();
});

afterEach(async () => {
	await f.close();
});

/** Openrig slice 15: the temporary folder of the job, beside its work folder and its session folder. */
const jobTmp = () => join(dirname(f.sessionDir), "tmp");

const teamLead = async (names: string[] = ["SECRET_A"]) => (await loadSandboxedTeamLeadArgv())({ ...f.sandboxedLaunchOptions, names, sessionFile: f.sessionFile, workDir: f.workDir });

async function theBwrapRun() {
	const calls = await f.bwrapCalls();
	expect(calls, "bwrap ran once").toHaveLength(1);
	return { args: calls[0] as string[], facts: parseBwrap(calls[0] as string[]) };
}

describe("teamLeadArgv with a sandbox setting", () => {
	it("is still a bash -c script, and no secret value or key value is in the argv", async () => {
		const argv = await teamLead();
		expect(argv.slice(0, 2)).toEqual(["bash", "-c"]);
		const text = argv.join("\n");
		for (const value of [SECRET_A, SECRET_B, KEY, OTHER]) expect(text).not.toContain(value);
	});

	it("needs the work folder: without it nothing is built", async () => {
		const teamLeadArgv = await loadSandboxedTeamLeadArgv();
		expect(() => teamLeadArgv({ ...f.sandboxedLaunchOptions, names: [], sessionFile: f.sessionFile })).toThrow();
	});

	it("runs pi inside one bwrap that binds the work folder, the session folder, and the job tmp folder read-write and nothing else", async () => {
		await f.launch(await teamLead());
		const { facts } = await theBwrapRun();
		const agentDir = (await loadTeamLeadAgentDir())(f.sessionFile);
		const rw = facts.rw.map((bind) => bind.src);
		expect(rw).toContain(f.workDir);
		expect(rw).toContain(f.sessionDir);
		for (const source of rw) expect([f.workDir, f.sessionDir, agentDir, jobTmp()], `read-write bind ${source}`).toContain(source);
		expect(facts.rw.some((bind) => isInside(agentDir, bind.src))).toBe(true);
	});

	it("binds the system, the nvm folder, and the pi install read-only, and no home folder, vault, .env folder, template, or other job", async () => {
		await f.launch(await teamLead());
		const { facts } = await theBwrapRun();
		const ro = facts.ro.map((bind) => bind.src);
		for (const folder of ["/usr", "/bin", "/lib", "/etc", f.nvmDir, f.piInstall]) expect(ro, `${folder} is bound read-only`).toContain(folder);
		const allowed = new Set([...SYSTEM_FOLDERS, f.nvmDir, f.piInstall, f.workDir, f.sessionDir, jobTmp(), join(f.template, "npm"), (await loadTeamLeadAgentDir())(f.sessionFile)]);
		for (const bind of facts.binds) expect(allowed.has(bind.src), `bind of ${bind.src}`).toBe(true);
		const sources = facts.binds.map((bind) => bind.src);
		for (const path of [f.home, f.vaultDir, join(f.home, "priority-dev-vision"), f.template, join(f.dir, "jobs")]) expect(sources).not.toContain(path);
	});

	it("remounts the root read-only after the last bind, and starts in the work folder with HOME set to it", async () => {
		await f.launch(await teamLead());
		const { facts } = await theBwrapRun();
		expect(facts.remountRo.map((remount) => remount.path)).toEqual(["/"]);
		expect(facts.remountRo[0]?.index).toBeGreaterThan(Math.max(...facts.binds.map((bind) => bind.index)));
		expect(facts.chdir).toBe(f.workDir);
		expect(facts.setenv.HOME).toBe(f.workDir);
	});

	it("puts no secret value and no key value in the argv of bwrap, and keeps the network open", async () => {
		await f.launch(await teamLead());
		const { args, facts } = await theBwrapRun();
		for (const value of [SECRET_A, SECRET_B, KEY, OTHER]) expect(args.join("\n")).not.toContain(value);
		expect(facts.flags).not.toContain("--unshare-net");
		expect(facts.flags).not.toContain("--unshare-all");
		expect(facts.flags).not.toContain("--clearenv");
	});

	it("gives pi the named secret, no model key, and no other secret and no other variable of the .env", async () => {
		await f.launch(await teamLead());
		expect(await f.bwrapCalls(), "pi runs inside bwrap").toHaveLength(1);
		const seen = await f.seen();
		expect(seen?.env.SECRET_A).toBe(SECRET_A);
		expect(Object.keys(seen?.env ?? {})).not.toContain("OPENROUTER_API_KEY");
		expect(Object.keys(seen?.env ?? {})).not.toContain("SECRET_B");
		expect(Object.keys(seen?.env ?? {})).not.toContain("OTHER_PROVIDER_SECRET");
		expect(JSON.stringify(seen?.env)).not.toContain(SECRET_B);
		expect(JSON.stringify(seen?.env)).not.toContain(OTHER);
	});

	it("gives pi the work folder as its folder and its HOME, the agent copy as PI_CODING_AGENT_DIR, and the node of nvm", async () => {
		await f.launch(await teamLead([]));
		const seen = await f.seen();
		expect(seen?.cwd).toBe(f.workDir);
		expect(seen?.env.HOME).toBe(f.workDir);
		expect(seen?.env.PI_CODING_AGENT_DIR).toBe((await loadTeamLeadAgentDir())(f.sessionFile));
		expect(seen?.env.FAKE_NVM).toBe("loaded");
	});

	it("runs pi with --mode rpc --session <file> and its extra arguments, and adds the built-in tools grep, find, and ls to the defaults", async () => {
		await f.launch(await teamLead([]));
		const args = (await f.seen())?.args ?? [];
		expect(args.slice(0, 4)).toEqual(["--mode", "rpc", "--session", f.sessionFile]);
		const at = args.indexOf("--tools");
		expect(at, "pi gets --tools").toBeGreaterThan(-1);
		const entries = (args[at + 1] ?? "").split(",");
		// Only +name entries add to the defaults. A plain name would make an allowlist and drop the extension tools, such as Agent.
		expect(entries.every((entry) => entry.startsWith("+"))).toBe(true);
		for (const tool of ["grep", "find", "ls"]) expect(entries).toContain(`+${tool}`);
		const rest = [...args.slice(0, at), ...args.slice(at + 2)];
		expect(rest).toEqual(["--mode", "rpc", "--session", f.sessionFile, "--provider", "openrouter", "--model", "some/model"]);
		for (const flag of ["--no-tools", "--no-builtin-tools", "--no-extensions"]) expect(args).not.toContain(flag);
	});

	it("copies the settings of the template to the agent folder, binds its npm folder read-only there, and leaves the template as it was", async () => {
		await f.launch(await teamLead([]));
		const agentDir = (await loadTeamLeadAgentDir())(f.sessionFile);
		expect(agentDir).not.toBe(f.template);
		expect(isInside(agentDir, f.sessionDir)).toBe(true);
		expect(await readFile(join(agentDir, "settings.json"), "utf8")).toBe(await readFile(join(f.template, "settings.json"), "utf8"));
		const { facts } = await theBwrapRun();
		expect(facts.ro.filter((bind) => bind.dest === join(agentDir, "npm")).map((bind) => bind.src)).toEqual([join(f.template, "npm")]);
		expect(facts.binds.map((bind) => bind.src)).not.toContain(f.template);
	});

	it("makes the agent folder again at a restart: a file that the team lead wrote there is gone", async () => {
		const argv = await teamLead([]);
		await f.launch(argv);
		const marker = join((await loadTeamLeadAgentDir())(f.sessionFile), "trust.json");
		await writeFile(marker, '{"trusted":true}');
		await f.launch(argv);
		expect(await f.exists(marker)).toBe(false);
		expect(await f.bwrapCalls()).toHaveLength(2);
	});

	it("does not start bwrap or pi when the vault holds no file of a named secret", async () => {
		await expect(f.launch(await teamLead(["NOT_IN_THE_VAULT"]))).rejects.toThrow();
		expect(await f.bwrapCalls()).toEqual([]);
		expect(await f.seen()).toBeNull();
	});

	it("binds each writable folder of the sandbox setting read-write, and not read-only", async () => {
		const mirror = join(f.dir, "repos", "acme", "app.git");
		await mkdir(mirror, { recursive: true });
		const argv = (await loadSandboxedTeamLeadArgv())({ ...f.sandboxedLaunchOptions, sandbox: { ...f.sandbox, writable: [mirror] }, names: [], sessionFile: f.sessionFile, workDir: f.workDir });
		await f.launch(argv);
		const { facts } = await theBwrapRun();
		expect(facts.rw.map((bind) => bind.src)).toContain(mirror);
		expect(facts.ro.map((bind) => bind.src)).not.toContain(mirror);
	});
});

describe("teamLeadArgv when bwrap refuses", () => {
	it("stops the start and never runs pi outside the sandbox", async () => {
		const failing = await openSandboxFixture({ bwrapFails: true });
		try {
			const argv = (await loadSandboxedTeamLeadArgv())({ ...failing.sandboxedLaunchOptions, names: [], sessionFile: failing.sessionFile, workDir: failing.workDir });
			await expect(failing.launch(argv)).rejects.toThrow();
			expect(await failing.bwrapCalls()).toHaveLength(1);
			expect(await failing.seen()).toBeNull();
		} finally {
			await failing.close();
		}
	});
});

describe("teamLeadArgv with no sandbox setting", () => {
	it("starts pi as before: no bwrap, the same arguments, and no PI_CODING_AGENT_DIR", async () => {
		const argv = (await loadSandboxedTeamLeadArgv())({ ...f.launchOptions, names: ["SECRET_A"], sessionFile: f.sessionFile, workDir: f.workDir });
		await f.launch(argv);
		expect(await f.bwrapCalls()).toEqual([]);
		const seen = await f.seen();
		expect(seen?.args).toEqual(["--mode", "rpc", "--session", f.sessionFile, "--provider", "openrouter", "--model", "some/model"]);
		expect(Object.keys(seen?.env ?? {})).not.toContain("PI_CODING_AGENT_DIR");
		expect(seen?.env.HOME).toBe(f.home);
	});
});

const INSPECTOR_ARGS = ["-p", "--no-session", "--no-mcp", "--no-extensions", "--no-skills", "--tools", "read,grep,find,ls", "--model", "some/model", "Which header does the deploy set?"];

describe("inspectorArgv with a sandbox setting", () => {
	const inspector = async () => (await loadSandboxedInspectorArgv())(f.sandboxedLaunchOptions, INSPECTOR_ARGS, f.workDir);

	it("is a bash -c script with no value in the argv, and it names no vault secret", async () => {
		const argv = await inspector();
		expect(argv.slice(0, 2)).toEqual(["bash", "-c"]);
		for (const value of [SECRET_A, SECRET_B, KEY, OTHER]) expect(argv.join("\n")).not.toContain(value);
		expect(argv).not.toContain("SECRET_A");
	});

	it("binds the explicit folder read-only and chdirs there even when the process starts elsewhere", async () => {
		await f.launch(await inspector(), f.home);
		const { facts } = await theBwrapRun();
		expect(facts.ro.map((bind) => bind.src)).toContain(f.workDir);
		expect(facts.chdir).toBe(f.workDir);
		for (const bind of facts.rw) {
			expect(isInside(f.workDir, bind.src), `read-write bind ${bind.src} holds the workspace`).toBe(false);
			expect(isInside(bind.src, f.workDir), `read-write bind ${bind.src} lies in the workspace`).toBe(false);
		}
	});

	it("binds no home folder, no vault, no .env folder, and no other job: only the system, nvm, the pi install, the workspace, and its own agent copy", async () => {
		await f.launch(await inspector(), f.workDir);
		const { facts } = await theBwrapRun();
		const agentDir = (await f.seen())?.env.PI_CODING_AGENT_DIR ?? "";
		const allowed = new Set([...SYSTEM_FOLDERS, f.nvmDir, f.piInstall, f.workDir, agentDir]);
		for (const bind of facts.binds) expect(allowed.has(bind.src), `bind of ${bind.src}`).toBe(true);
		expect(facts.remountRo.map((remount) => remount.path)).toEqual(["/"]);
	});

	it("gives pi the model key and no vault secret, a HOME that is not the real home, and the workspace as its folder", async () => {
		await f.launch(await inspector(), f.workDir);
		const seen = await f.seen();
		expect(seen?.env.OPENROUTER_API_KEY).toBe(KEY);
		expect(Object.keys(seen?.env ?? {})).not.toContain("SECRET_A");
		expect(Object.keys(seen?.env ?? {})).not.toContain("OTHER_PROVIDER_SECRET");
		expect(seen?.env.HOME).not.toBe(f.home);
		expect(seen?.cwd).toBe(f.workDir);
	});

	it("gives pi its own copy of the agent folder, apart from the template and outside the workspace and the session folder of any team lead", async () => {
		await f.launch(await inspector(), f.workDir);
		const agentDir = (await f.seen())?.env.PI_CODING_AGENT_DIR ?? "";
		expect(agentDir).not.toBe("");
		expect(agentDir).not.toBe(f.template);
		expect(isInside(agentDir, f.workDir)).toBe(false);
		expect(isInside(agentDir, f.sessionDir)).toBe(false);
		expect(await readFile(join(agentDir, "settings.json"), "utf8")).toBe(await readFile(join(f.template, "settings.json"), "utf8"));
		const { facts } = await theBwrapRun();
		expect(facts.rw.some((bind) => isInside(agentDir, bind.src))).toBe(true);
	});

	it("passes the arguments of the inspector to pi unchanged, with the read-only tools and no added tool", async () => {
		await f.launch(await inspector(), f.workDir);
		expect(await f.bwrapCalls(), "pi runs inside bwrap").toHaveLength(1);
		expect((await f.seen())?.args).toEqual(INSPECTOR_ARGS);
	});

	it("does not run pi when bwrap refuses", async () => {
		const failing = await openSandboxFixture({ bwrapFails: true });
		try {
			const argv = (await loadSandboxedInspectorArgv())(failing.sandboxedLaunchOptions, INSPECTOR_ARGS, failing.workDir);
			await expect(failing.launch(argv, failing.workDir)).rejects.toThrow();
			expect(await failing.seen()).toBeNull();
		} finally {
			await failing.close();
		}
	});
});

describe("inspectorArgv with no sandbox setting", () => {
	it("runs pi as before: no bwrap, and the arguments unchanged", async () => {
		await f.launch((await loadSandboxedInspectorArgv())(f.launchOptions, INSPECTOR_ARGS, f.workDir), f.workDir);
		expect(await f.bwrapCalls()).toEqual([]);
		expect((await f.seen())?.args).toEqual(INSPECTOR_ARGS);
	});
});

/** What is mounted at /tmp when the command starts: the last mount of /tmp wins. "memory" is a tmpfs, else the source folder of the bind. */
function atTmp(args: string[]): string | undefined {
	const facts = parseBwrap(args);
	const bind = facts.binds.filter((entry) => entry.dest === "/tmp").at(-1);
	const tmpfs = args.findLastIndex((word, at) => word === "--tmpfs" && args[at + 1] === "/tmp");
	if (bind !== undefined && bind.index > tmpfs) return bind.src;
	return tmpfs < 0 ? undefined : "memory";
}

/** The launch of a second team lead on the same machine, with its own job folder beside the first one. */
async function secondTeamLead() {
	const jobDir = join(f.dir, "jobs", "team-lead-2");
	const workDir = join(jobDir, "work");
	const sessionDir = join(jobDir, "session");
	for (const folder of [workDir, sessionDir]) await mkdir(folder, { recursive: true });
	const argv = (await loadSandboxedTeamLeadArgv())({ ...f.sandboxedLaunchOptions, names: [], sessionFile: join(sessionDir, "team-lead-2.jsonl"), workDir });
	return { jobDir, tmp: join(jobDir, "tmp"), workDir, argv };
}

// Openrig slice 15, Job files survive a machine restart: /tmp of a team lead is the folder <jobsRoot>/<childId>/tmp on disk.
describe("/tmp of a sandboxed team lead", () => {
	it("is the tmp folder of its job on disk, writable, and the launch makes it", async () => {
		expect(await f.exists(jobTmp())).toBe(false);
		await f.launch(await teamLead([]));
		const { args, facts } = await theBwrapRun();
		expect(atTmp(args)).toBe(jobTmp());
		expect(facts.rw.filter((bind) => bind.dest === "/tmp").map((bind) => bind.src)).toEqual([jobTmp()]);
		expect((await lstat(jobTmp())).isDirectory()).toBe(true);
	});

	it("keeps its files at the next start", async () => {
		const argv = await teamLead([]);
		await f.launch(argv);
		await mkdir(jobTmp(), { recursive: true });
		await writeFile(join(jobTmp(), "half-done.patch"), "a patch\n");
		await f.launch(argv);
		const calls = await f.bwrapCalls();
		expect(calls.map(atTmp)).toEqual([jobTmp(), jobTmp()]);
		expect(await readFile(join(jobTmp(), "half-done.patch"), "utf8")).toBe("a patch\n");
	});

	it("is its own folder only: a second team lead gets the tmp folder of its own job, and no bind shows that of the first", async () => {
		await f.launch(await teamLead([]));
		const second = await secondTeamLead();
		await f.launch(second.argv);
		const calls = await f.bwrapCalls();
		expect(calls.map(atTmp)).toEqual([jobTmp(), second.tmp]);
		for (const bind of parseBwrap(calls[1] as string[]).binds) {
			expect(isInside(jobTmp(), bind.src), `bind of ${bind.src} shows the first tmp folder`).toBe(false);
			expect(isInside(bind.src, dirname(f.sessionDir)), `bind of ${bind.src} lies in the first job`).toBe(false);
		}
	});

	it("is mounted before every bind under /tmp, so it hides none of them", async () => {
		const shared = await mkdtemp("/tmp/sandbox-ro-");
		try {
			const argv = (await loadSandboxedTeamLeadArgv())({ ...f.sandboxedLaunchOptions, sandbox: { ...f.sandbox, readOnly: [...f.sandbox.readOnly, shared] }, names: [], sessionFile: f.sessionFile, workDir: f.workDir });
			await f.launch(argv);
			const { facts } = await theBwrapRun();
			const tmp = facts.binds.find((bind) => bind.dest === "/tmp");
			const under = facts.binds.find((bind) => bind.dest === shared);
			expect(tmp?.src).toBe(jobTmp());
			expect(under?.index).toBeGreaterThan(tmp?.index ?? Number.POSITIVE_INFINITY);
		} finally {
			await rm(shared, { recursive: true, force: true });
		}
	});

	it("never follows a link in place of the tmp folder to another job: that job's files are neither bound nor changed", async () => {
		const other = join(f.dir, "jobs", "team-lead-2", "tmp");
		await mkdir(other, { recursive: true });
		await writeFile(join(other, "private.txt"), "of team lead 2\n");
		await symlink(join("..", "team-lead-2", "tmp"), jobTmp());
		await f.launch(await teamLead([]));
		const { args, facts } = await theBwrapRun();
		expect(atTmp(args)).toBe(jobTmp());
		expect((await lstat(jobTmp())).isSymbolicLink(), "the link is gone before bwrap follows it").toBe(false);
		expect((await lstat(jobTmp())).isDirectory()).toBe(true);
		expect(await readdir(jobTmp())).toEqual([]);
		for (const bind of facts.binds) expect(isInside(bind.src, dirname(other)), `bind of ${bind.src}`).toBe(false);
		expect(await readdir(other)).toEqual(["private.txt"]);
		expect(await readFile(join(other, "private.txt"), "utf8")).toBe("of team lead 2\n");
	});

	it("never follows a link to a folder that does not exist: it makes nothing there, and the team lead starts", async () => {
		const elsewhere = join(f.dir, "home", "not-yet");
		await symlink(elsewhere, jobTmp());
		await expect(f.launch(await teamLead([]))).resolves.toBeUndefined();
		const { args } = await theBwrapRun();
		expect(atTmp(args)).toBe(jobTmp());
		expect((await lstat(jobTmp())).isDirectory()).toBe(true);
		expect(await f.exists(elsewhere)).toBe(false);
	});
});

describe("/tmp of the other sandboxes", () => {
	it("stays in memory for an inspector, and it makes no tmp folder in the job it reads", async () => {
		await f.launch((await loadSandboxedInspectorArgv())(f.sandboxedLaunchOptions, INSPECTOR_ARGS, f.workDir), f.workDir);
		const { args } = await theBwrapRun();
		expect(atTmp(args)).toBe("memory");
		expect(await f.exists(jobTmp())).toBe(false);
	});

	it("stays in memory for a git command", async () => {
		await f.launch(gitArgv({ vaultDir: f.vaultDir, names: [], readOnly: [], writable: [], workDir: f.workDir, args: ["version"] }));
		const { args } = await theBwrapRun();
		expect(atTmp(args)).toBe("memory");
		expect(await f.exists(jobTmp())).toBe(false);
	});
});

const bwrapOnPath = (process.env.PATH ?? "").split(":").some((folder) => existsSync(join(folder, "bwrap")));

describe.skipIf(!bwrapOnPath)("/tmp with real bwrap (skipped: bwrap is not on PATH)", { timeout: 60_000 }, () => {
	/** Run a team lead launch with the machine's own bwrap. The fake pi is the shell text `body`; its folder is the work folder. */
	const realRun = async (argv: string[], body: string) => {
		await writeFile(f.piPath, `#!/bin/sh\nset -e\n${body}\n`);
		await promisify(execFile)(argv[0] as string, argv.slice(1), { cwd: f.dir, env: { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: f.home } });
	};

	it("keeps what one start wrote to /tmp for the next one, and shows it to no other team lead", async () => {
		const argv = await teamLead([]);
		await realRun(argv, "echo kept > /tmp/note");
		expect(await readFile(join(jobTmp(), "note"), "utf8")).toBe("kept\n");
		await realRun(argv, "cat /tmp/note > read-back");
		expect(await readFile(join(f.workDir, "read-back"), "utf8")).toBe("kept\n");
		const second = await secondTeamLead();
		await realRun(second.argv, "if [ -e /tmp/note ]; then echo seen; else echo none; fi > read-back");
		expect(await readFile(join(second.workDir, "read-back"), "utf8")).toBe("none\n");
	});
});
