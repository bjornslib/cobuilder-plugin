import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isInside, parseBwrap, SYSTEM_FOLDERS } from "../test_support/bwrap_argv.ts";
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

	it("runs pi inside one bwrap that binds the work folder and the session folder read-write and nothing else", async () => {
		await f.launch(await teamLead());
		const { facts } = await theBwrapRun();
		const agentDir = (await loadTeamLeadAgentDir())(f.sessionFile);
		const rw = facts.rw.map((bind) => bind.src);
		expect(rw).toContain(f.workDir);
		expect(rw).toContain(f.sessionDir);
		for (const source of rw) expect([f.workDir, f.sessionDir, agentDir], `read-write bind ${source}`).toContain(source);
		expect(facts.rw.some((bind) => isInside(agentDir, bind.src))).toBe(true);
	});

	it("binds the system, the nvm folder, and the pi install read-only, and no home folder, vault, .env folder, template, or other job", async () => {
		await f.launch(await teamLead());
		const { facts } = await theBwrapRun();
		const ro = facts.ro.map((bind) => bind.src);
		for (const folder of ["/usr", "/bin", "/lib", "/etc", f.nvmDir, f.piInstall]) expect(ro, `${folder} is bound read-only`).toContain(folder);
		const allowed = new Set([...SYSTEM_FOLDERS, f.nvmDir, f.piInstall, f.workDir, f.sessionDir, (await loadTeamLeadAgentDir())(f.sessionFile)]);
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

	it("copies the template agent folder to the agent copy: its settings and its npm folder, and leaves the template as it was", async () => {
		await f.launch(await teamLead([]));
		const agentDir = (await loadTeamLeadAgentDir())(f.sessionFile);
		expect(agentDir).not.toBe(f.template);
		expect(isInside(agentDir, f.sessionDir)).toBe(true);
		for (const file of ["settings.json", join("npm", "node_modules", "@tintinweb", "pi-subagents", "package.json")]) {
			expect(await readFile(join(agentDir, file), "utf8")).toBe(await readFile(join(f.template, file), "utf8"));
		}
		const { facts } = await theBwrapRun();
		expect(facts.binds.map((bind) => bind.src)).not.toContain(f.template);
	});

	it("keeps the agent copy at a restart: a file that pi wrote there is still there", async () => {
		const argv = await teamLead([]);
		await f.launch(argv);
		const marker = join((await loadTeamLeadAgentDir())(f.sessionFile), "trust.json");
		await writeFile(marker, '{"trusted":true}');
		await f.launch(argv);
		expect(await readFile(marker, "utf8")).toBe('{"trusted":true}');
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
