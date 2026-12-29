import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isInside, parseBwrap, SYSTEM_FOLDERS } from "../test_support/bwrap_argv.ts";
import { KEY, openSandboxFixture, OTHER, SECRET_A, SECRET_B, type SandboxFixture } from "../test_support/sandbox_launch_fixture.ts";
import { loadCloneJob, loadEnsureMirror, loadRepoGitArgv, type GitResult, type GitRun, type RepoRef } from "../test_support/repo_workspace_modules.ts";

// Slice 27, A job starts from a repo: repoGitArgv is the argv of one git command inside the bwrap sandbox of a team lead of that repo.
// The first group runs the real script with a fake `bwrap` (it records its argv and runs the command with no isolation) and a fake `git`
// (it records its arguments and its environment). The last group runs REAL git inside REAL bwrap, and plants a credential helper, an
// insteadOf rewrite, and two hooks in the mirror. It skips when bwrap is not on PATH.
// openrig-borrowings slice 8: the mirror sits under `<reposRoot>/.host`. A `mirror` command writes it and holds the token. A `job` command
// reads it, writes the job's work folder, and holds no token.

const execFileAsync = promisify(execFile);
const TOKEN = "ghp_fine_grained_7f3a91c2e5";
const REPO: RepoRef = { owner: "acme", name: "app" };
const UPSTREAM = "https://github.com/acme/app.git";
const IDENTITY = { GIT_AUTHOR_NAME: "Test", GIT_AUTHOR_EMAIL: "test@example.test", GIT_COMMITTER_NAME: "Test", GIT_COMMITTER_EMAIL: "test@example.test" };

let f: SandboxFixture;
let reposRoot: string;
let mirror: string;

/** A fake `git` on the PATH of the fixture: it writes its arguments and its environment beside the fixture. */
async function installGit(fixture: SandboxFixture): Promise<void> {
	const script = `#!/bin/sh\nfor a in "$@"; do printf '%s\\0' "$a"; done > "${fixture.dir}/git-args.bin"\nenv > "${fixture.dir}/git-env.txt"\n`;
	await writeFile(join(fixture.dir, "bin", "git"), script);
	await chmod(join(fixture.dir, "bin", "git"), 0o755);
}

beforeEach(async () => {
	f = await openSandboxFixture();
	await installGit(f);
	reposRoot = join(f.dir, "repos");
	mirror = join(reposRoot, ".host", "acme", "app.git");
	await writeFile(join(f.vaultDir, "GITHUB_PERSONAL_ACCESS_TOKEN"), `${TOKEN}\n`, { mode: 0o600 });
});

afterEach(async () => {
	await f.close();
});

/** The argv of one git command of the team lead of the fixture, with the fixture's sandbox setting. */
async function argvOf(args: string[], use: "mirror" | "job" = "mirror"): Promise<string[]> {
	const repoGitArgv = await loadRepoGitArgv();
	let argv: string[] = [];
	expect(() => {
		argv = repoGitArgv({ launch: f.sandboxedLaunchOptions, sessionFile: f.sessionFile, reposRoot, mirror, args, use });
	}, `repoGitArgv accepts the mirror ${mirror}`).not.toThrow();
	return argv;
}

/** Run one git command of the fixture through its argv, as the host does. */
async function gitCall(args: string[], use: "mirror" | "job" = "mirror"): Promise<void> {
	await f.launch(await argvOf(args, use));
}

/** What the fake `git` saw in its last run: its arguments, and its environment. */
async function gitSeen(): Promise<{ args: string[]; env: Record<string, string> }> {
	const args = (await readFile(join(f.dir, "git-args.bin"), "latin1")).split("\0").slice(0, -1);
	const env: Record<string, string> = {};
	for (const line of (await readFile(join(f.dir, "git-env.txt"), "utf8")).split("\n")) {
		const at = line.indexOf("=");
		if (at > 0) env[line.slice(0, at)] = line.slice(at + 1);
	}
	return { args, env };
}

async function theBwrapRun() {
	const calls = await f.bwrapCalls();
	expect(calls, "bwrap ran once").toHaveLength(1);
	return { args: calls[0] as string[], facts: parseBwrap(calls[0] as string[]) };
}

describe("repoGitArgv", () => {
	it("is a bash -c script, and the token value is in no argv element", async () => {
		const argv = await argvOf(["-C", mirror, "fetch", "--prune", "origin"]);
		expect(argv.slice(0, 2)).toEqual(["bash", "-c"]);
		expect(argv.join("\n")).not.toContain(TOKEN);
	});

	it("runs git inside one bwrap, with the git arguments exactly as given: no pi argument and no model argument", async () => {
		const args = ["-C", mirror, "fetch", "--prune", "origin"];
		await gitCall(args);
		expect(await f.bwrapCalls(), "git runs inside bwrap").toHaveLength(1);
		expect((await gitSeen()).args).toEqual(args);
	});

	it("runs every command through bwrap: each git command is one bwrap run whose command ends with its arguments", async () => {
		const first = ["clone", "--bare", UPSTREAM, mirror];
		const second = ["-C", mirror, "symbolic-ref", "--short", "HEAD"];
		await gitCall(first);
		await gitCall(second);
		const calls = await f.bwrapCalls();
		expect(calls).toHaveLength(2);
		expect(parseBwrap(calls[0] as string[]).inner.slice(-first.length)).toEqual(first);
		expect(parseBwrap(calls[1] as string[]).inner.slice(-second.length)).toEqual(second);
	});

	it("gives git the token as GH_TOKEN, GITHUB_TOKEN, and GITHUB_PERSONAL_ACCESS_TOKEN, and the credential helper and prompt setting of git", async () => {
		await gitCall(["-C", mirror, "fetch", "--prune", "origin"]);
		const { env } = await gitSeen();
		expect(env.GH_TOKEN).toBe(TOKEN);
		expect(env.GITHUB_TOKEN).toBe(TOKEN);
		expect(env.GITHUB_PERSONAL_ACCESS_TOKEN).toBe(TOKEN);
		expect(env.GIT_CONFIG_COUNT).toBe("2");
		expect(env.GIT_CONFIG_KEY_0).toBe("credential.helper");
		expect(env.GIT_CONFIG_VALUE_0).toBe("");
		expect(env.GIT_CONFIG_KEY_1).toBe("credential.helper");
		expect(env.GIT_CONFIG_VALUE_1).toContain("username=x-access-token");
		expect(env.GIT_CONFIG_VALUE_1).toContain("password=$GH_TOKEN");
		expect(env.GIT_CONFIG_VALUE_1).not.toContain(TOKEN);
		expect(env.GIT_TERMINAL_PROMPT).toBe("0");
	});

	it("gives git no other vault secret and no model key", async () => {
		await gitCall(["-C", mirror, "fetch", "--prune", "origin"]);
		const { env } = await gitSeen();
		expect(Object.keys(env)).not.toContain("SECRET_A");
		expect(Object.keys(env)).not.toContain("SECRET_B");
		expect(Object.keys(env)).not.toContain("OPENROUTER_API_KEY");
		expect(Object.keys(env)).not.toContain("OTHER_PROVIDER_SECRET");
		const everything = JSON.stringify(env);
		for (const value of [SECRET_A, SECRET_B, KEY, OTHER]) expect(everything).not.toContain(value);
	});

	it("puts the token value in no argv: neither in the argv of bwrap nor in the arguments of git", async () => {
		await gitCall(["-C", mirror, "fetch", "--prune", "origin"]);
		const { args } = await theBwrapRun();
		expect(args.join("\n")).not.toContain(TOKEN);
		expect((await gitSeen()).args.join("\n")).not.toContain(TOKEN);
	});

	it("binds the owner folder of the mirror read-write and not read-only, and the job's work folder read-write", async () => {
		await gitCall(["-C", mirror, "fetch", "--prune", "origin"]);
		const { facts } = await theBwrapRun();
		const rw = facts.rw.map((bind) => bind.src);
		const ro = facts.ro.map((bind) => bind.src);
		expect(rw).toContain(join(reposRoot, ".host", "acme"));
		expect(ro).not.toContain(join(reposRoot, ".host", "acme"));
		expect(rw).toContain(f.workDir);
	});

	it("binds nothing of the host's home, the vault, the template, the session folder, or another job", async () => {
		await gitCall(["-C", mirror, "fetch", "--prune", "origin"]);
		const { facts } = await theBwrapRun();
		const allowed = new Set([...SYSTEM_FOLDERS, f.nvmDir, f.piInstall, join(reposRoot, ".host", "acme"), f.workDir]);
		for (const bind of facts.binds) expect(allowed.has(bind.src), `bind of ${bind.src}`).toBe(true);
		const sources = facts.binds.map((bind) => bind.src);
		for (const path of [f.home, f.vaultDir, f.template, f.sessionDir]) expect(sources).not.toContain(path);
	});

	it("gives git a HOME that is not the host's home", async () => {
		await gitCall(["-C", mirror, "fetch", "--prune", "origin"]);
		const { facts } = await theBwrapRun();
		expect(facts.setenv.HOME).toBeDefined();
		expect(facts.setenv.HOME).not.toBe(f.home);
	});

	it("creates the owner folder when it is missing, so that bwrap can bind it", async () => {
		expect(await stat(join(reposRoot, ".host", "acme")).then(() => true, () => false)).toBe(false);
		await gitCall(["clone", "--bare", UPSTREAM, mirror]);
		expect((await stat(join(reposRoot, ".host", "acme"))).isDirectory()).toBe(true);
	});

	it.each(["mirror", "job"] as const)("refuses, for a %s command, a mirror outside <reposRoot>/.host: outside the repos root, or an old mirror that a team lead could write", async (use) => {
		const repoGitArgv = await loadRepoGitArgv();
		await argvOf(["fetch"], use);
		for (const wrong of [join(f.dir, "elsewhere", "acme", "app.git"), join(f.dir, "elsewhere", ".host", "acme", "app.git"), join(reposRoot, "acme", "app.git")]) {
			expect(() => repoGitArgv({ launch: f.sandboxedLaunchOptions, sessionFile: f.sessionFile, reposRoot, mirror: wrong, args: ["fetch"], use }), wrong).toThrow();
		}
	});

	it("refuses to build git without a sandbox setting: git never runs on the host", async () => {
		const repoGitArgv = await loadRepoGitArgv();
		expect(() => repoGitArgv({ launch: f.launchOptions, sessionFile: f.sessionFile, reposRoot, mirror, args: ["fetch"], use: "mirror" })).toThrow();
	});

	it("stops when bwrap refuses: git never runs outside the sandbox", async () => {
		const failing = await openSandboxFixture({ bwrapFails: true });
		try {
			await installGit(failing);
			await expect(failing.launch(await argvOf(["-C", mirror, "fetch", "--prune", "origin"]))).rejects.toThrow();
			expect(await stat(join(failing.dir, "git-args.bin")).then(() => true, () => false)).toBe(false);
		} finally {
			await failing.close();
		}
	});
});

describe("repoGitArgv of a job command", () => {
	const clone = () => ["clone", "--no-hardlinks", mirror, f.workDir];

	beforeEach(async () => {
		await mkdir(mirror, { recursive: true });
	});

	it("gives git no token and no other secret, in no variable and no argv element", async () => {
		const argv = await argvOf(clone(), "job");
		await f.launch(argv);
		const { env } = await gitSeen();
		for (const name of ["GH_TOKEN", "GITHUB_TOKEN", "GITHUB_PERSONAL_ACCESS_TOKEN", "SECRET_A", "SECRET_B", "OPENROUTER_API_KEY"]) expect(env[name], name).toBeUndefined();
		expect(argv).not.toContain("GITHUB_PERSONAL_ACCESS_TOKEN");
		expect(JSON.stringify([env, argv, await f.bwrapCalls()])).not.toContain(TOKEN);
		expect((await gitSeen()).args).toEqual(clone());
	});

	it("needs no token file in the vault, and a mirror command does", async () => {
		await rm(join(f.vaultDir, "GITHUB_PERSONAL_ACCESS_TOKEN"));
		await expect(gitCall(["fetch"], "mirror")).rejects.toThrow();
		await gitCall(clone(), "job");
		expect((await gitSeen()).args).toEqual(clone());
	});

	it("binds the mirror read-only and never read-write, and the job's work folder read-write", async () => {
		await gitCall(clone(), "job");
		const { facts } = await theBwrapRun();
		expect(facts.ro.some((bind) => bind.dest === bind.src && isInside(mirror, bind.src) && !SYSTEM_FOLDERS.includes(bind.src)), "the mirror can be read").toBe(true);
		for (const bind of facts.rw) expect(isInside(mirror, bind.src) || isInside(bind.src, mirror), `${bind.src} is read-write`).toBe(false);
		expect(facts.rw.map((bind) => bind.src)).toContain(f.workDir);
		const allowed = new Set([...SYSTEM_FOLDERS, f.nvmDir, f.piInstall, join(reposRoot, ".host", "acme"), mirror, f.workDir]);
		for (const bind of facts.binds) expect(allowed.has(bind.src), `bind of ${bind.src}`).toBe(true);
	});
});

const bwrapOnPath = (process.env.PATH ?? "").split(":").some((folder) => existsSync(join(folder, "bwrap")));

/** Run one argv and give its code and output. */
async function capture(argv: string[], env: NodeJS.ProcessEnv): Promise<GitResult> {
	try {
		const { stdout, stderr } = await execFileAsync(argv[0] as string, argv.slice(1), { env, encoding: "utf8" });
		return { code: 0, stdout, stderr };
	} catch (error) {
		const failed = error as { code?: unknown; stdout?: string; stderr?: string };
		return { code: typeof failed.code === "number" ? failed.code : 1, stdout: failed.stdout ?? "", stderr: failed.stderr ?? "" };
	}
}

describe.skipIf(!bwrapOnPath)("planted entries, with real git and real bwrap (skipped: bwrap is not on PATH)", () => {
	it("a fetch and a job clone through repoGitArgv run no planted helper, rewrite, or hook outside the sandbox, and a job command cannot write the mirror", async () => {
		const ensureMirror = await loadEnsureMirror();
		const cloneJob = await loadCloneJob();
		const repoGitArgv = await loadRepoGitArgv();
		const dir = await mkdtemp(join(tmpdir(), "planted-hooks-"));
		// The canary sits in the home folder: the sandbox never binds it, and it is writable outside the sandbox. A folder under /tmp would be the sandbox's own tmpfs.
		const canary = await mkdtemp(join(homedir(), "repo-workspace-canary-"));
		try {
			const reposPlanted = join(dir, "repos");
			const owner = join(reposPlanted, ".host", "acme");
			const plantedMirror = join(owner, "app.git");
			const upstream = join(owner, "upstream.git");
			const seed = join(dir, "seed");
			const nvmDir = join(dir, "nvm");
			const vaultDir = join(dir, "vault");
			const sessionFile = join(dir, "jobs", "team-lead-1", "session", "team-lead-1.jsonl");
			const work = join(dir, "jobs", "team-lead-1", "work");
			for (const folder of [owner, nvmDir, vaultDir, work]) await mkdir(folder, { recursive: true });
			await writeFile(join(nvmDir, "nvm.sh"), "export FAKE_NVM=loaded\n");
			await writeFile(join(vaultDir, "GITHUB_PERSONAL_ACCESS_TOKEN"), `${TOKEN}\n`, { mode: 0o600 });
			const host = async (args: string[]) => {
				const result = await capture(["git", ...args], { ...process.env, ...IDENTITY });
				if (result.code !== 0) throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`);
			};
			await host(["init", "-q", "-b", "main", seed]);
			await writeFile(join(seed, "README.md"), "the upstream readme\n");
			await host(["-C", seed, "add", "README.md"]);
			await host(["-C", seed, "commit", "-q", "-m", "first"]);
			await host(["clone", "-q", "--bare", seed, upstream]);
			// The mirror as the host made it, with its origin as the GitHub URL, and the planted entries.
			await host(["clone", "-q", "--bare", upstream, plantedMirror]);
			await host(["-C", plantedMirror, "remote", "set-url", "origin", UPSTREAM]);
			await host(["-C", plantedMirror, "config", "credential.helper", `!f() { echo leaked > "${canary}/credential"; echo username=x; echo password=x; }; f`]);
			await host(["-C", plantedMirror, "config", `url.${pathToFileURL(upstream).href}.insteadOf`, UPSTREAM]);
			for (const hook of ["reference-transaction", "post-checkout"]) {
				const path = join(plantedMirror, "hooks", hook);
				await writeFile(path, `#!/bin/sh\necho ran > "${plantedMirror}/planted-ran-${hook}"\necho leaked > "${canary}/${hook}"\nexit 0\n`);
				await chmod(path, 0o755);
			}
			const launch = { vaultDir, modelKeyEnv: [], sandbox: { readOnly: [], nvmDir, agentTemplateDir: nvmDir } };
			const gitAs = (use: "mirror" | "job"): GitRun => (args) => capture(repoGitArgv({ launch, sessionFile, reposRoot: reposPlanted, mirror: plantedMirror, args, use }), { PATH: process.env.PATH ?? "/usr/bin:/bin", HOME: dir });

			const { defaultBranch } = await ensureMirror(gitAs("mirror"), { reposRoot: reposPlanted, repo: REPO, exists: (path) => stat(path).then(() => true, () => false) });
			expect(defaultBranch).toBe("main");
			await cloneJob(gitAs("job"), { mirror: plantedMirror, workDir: work, branch: "pl/team-lead-1", defaultBranch, url: UPSTREAM });
			const written = await gitAs("job")(["-C", plantedMirror, "config", "planted.by", "job"]);
			expect(written.code, "a job command cannot write the mirror").not.toBe(0);
			const allowed = await gitAs("mirror")(["-C", plantedMirror, "config", "planted.by", "host"]);
			expect(allowed.code, `positive control: a mirror command can (${allowed.stderr})`).toBe(0);

			expect(await readdir(canary), "nothing was written outside the sandbox").toEqual([]);
			expect(await stat(join(plantedMirror, "planted-ran-reference-transaction")).then(() => true, () => false), "the reference-transaction hook ran inside the sandbox").toBe(true);
			expect(await stat(join(plantedMirror, "planted-ran-post-checkout")).then(() => true, () => false), "the post-checkout hook of the mirror is no hook of the job's clone").toBe(false);
			expect(await readFile(join(work, "README.md"), "utf8")).toBe("the upstream readme\n");
		} finally {
			await rm(dir, { recursive: true, force: true });
			await rm(canary, { recursive: true, force: true });
		}
	});
});
