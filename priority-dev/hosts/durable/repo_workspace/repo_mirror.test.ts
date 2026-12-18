import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadAddWorktree, loadEnsureMirror, loadMirrorPath, type GitResult, type GitRun, type RepoRef } from "../test_support/repo_workspace_modules.ts";

// Slice 27, A job starts from a repo: ensureMirror makes or updates the shared bare mirror of a repo, and addWorktree adds one job's worktree.
// The first groups give a fake GitRun, and pin the commands. The last group runs REAL git on a local remote: the GitHub URL is rewritten to that
// remote by the environment of each command, as the tests do. The production code sets no rewrite.

const execFileAsync = promisify(execFile);
const REPO: RepoRef = { owner: "acme", name: "app" };
const UPSTREAM = "https://github.com/acme/app.git";
const TOKEN = "ghp_mirror_token_9b1e";
const REPOS = "/srv/repos";
const MIRROR = "/srv/repos/acme/app.git";
const FETCH_REFSPEC = "+refs/heads/*:refs/remotes/origin/*";
const IDENTITY = { GIT_AUTHOR_NAME: "Test", GIT_AUTHOR_EMAIL: "test@example.test", GIT_COMMITTER_NAME: "Test", GIT_COMMITTER_EMAIL: "test@example.test" };

const never = async () => false;
const existing = (...paths: string[]) => async (path: string) => paths.includes(path);
const exists = (path: string) => stat(path).then(() => true, () => false);

/** A GitRun that records each command and answers 0 with `main` on stdout, unless `answer` names another result for it. */
function recording(answer: (args: string[]) => Partial<GitResult> = () => ({})) {
	const calls: string[][] = [];
	const git: GitRun = async (args) => {
		calls.push(args);
		return { code: 0, stdout: "main\n", stderr: "", ...answer(args) };
	};
	return { git, calls };
}

/** Run one argv and give its code and output, as a GitRun does. */
async function capture(argv: string[], o: { cwd?: string; env?: NodeJS.ProcessEnv } = {}): Promise<GitResult> {
	try {
		const { stdout, stderr } = await execFileAsync(argv[0] as string, argv.slice(1), { cwd: o.cwd, env: o.env, encoding: "utf8" });
		return { code: 0, stdout, stderr };
	} catch (error) {
		const failed = error as { code?: unknown; stdout?: string; stderr?: string };
		return { code: typeof failed.code === "number" ? failed.code : 1, stdout: failed.stdout ?? "", stderr: failed.stderr ?? "" };
	}
}

/** Run real git for the setup and the checks of a test, and give its output. */
async function setup(args: string[]): Promise<string> {
	const { stdout } = await execFileAsync("git", args, { env: { ...process.env, ...IDENTITY }, encoding: "utf8" });
	return stdout.trim();
}

/** A GitRun over real git: `https://github.com/acme/app.git` is rewritten to `upstream` by the environment of each command. */
function localGit(upstream: string, extra: Record<string, string> = {}): GitRun {
	const rewrite = { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: `url.${pathToFileURL(upstream).href}.insteadOf`, GIT_CONFIG_VALUE_0: UPSTREAM };
	return (args, o) => capture(["git", ...args], { cwd: o?.cwd, env: { ...process.env, ...IDENTITY, ...rewrite, ...extra } });
}

/** Commit one file in the seed repository and push it to the upstream main. Give the new head. */
async function pushCommit(seed: string, upstream: string, file: string, text: string): Promise<string> {
	await writeFile(join(seed, file), text);
	await setup(["-C", seed, "add", file]);
	await setup(["-C", seed, "commit", "-q", "-m", `add ${file}`]);
	await setup(["-C", seed, "push", "-q", upstream, "main"]);
	return setup(["-C", seed, "rev-parse", "HEAD"]);
}

describe("mirrorPath", () => {
	it("is reposRoot/owner/name.git", async () => {
		const mirrorPath = await loadMirrorPath();
		expect(mirrorPath(REPOS, REPO)).toBe(MIRROR);
	});

	it("joins with posix separators, so a reposRoot that ends in a slash gives the same path", async () => {
		const mirrorPath = await loadMirrorPath();
		expect(mirrorPath(`${REPOS}/`, REPO)).toBe(MIRROR);
	});
});

describe("ensureMirror with a fake git", () => {
	it("clones the plain https URL as a bare mirror when the mirror does not exist", async () => {
		const ensureMirror = await loadEnsureMirror();
		const { git, calls } = recording();
		await ensureMirror(git, { reposRoot: REPOS, repo: REPO, exists: never });
		expect(calls[0]).toEqual(["clone", "--bare", UPSTREAM, MIRROR]);
	});

	it("does not clone a mirror that exists", async () => {
		const ensureMirror = await loadEnsureMirror();
		const { git, calls } = recording();
		await ensureMirror(git, { reposRoot: REPOS, repo: REPO, exists: existing(MIRROR) });
		expect(calls.filter((args) => args[0] === "clone")).toEqual([]);
	});

	it("sets the remote-tracking refspec, then fetches with prune, at each start and in that order", async () => {
		const ensureMirror = await loadEnsureMirror();
		for (const exists of [never, existing(MIRROR)]) {
			const { git, calls } = recording();
			await ensureMirror(git, { reposRoot: REPOS, repo: REPO, exists });
			const config = calls.findIndex((args) => args.join(" ") === ["-C", MIRROR, "config", "remote.origin.fetch", FETCH_REFSPEC].join(" "));
			const fetch = calls.findIndex((args) => args.join(" ") === ["-C", MIRROR, "fetch", "--prune", "origin"].join(" "));
			expect(config, "the refspec is set").toBeGreaterThanOrEqual(0);
			expect(fetch, "the mirror is fetched").toBeGreaterThanOrEqual(0);
			expect(config, "the refspec is set before the fetch").toBeLessThan(fetch);
		}
	});

	it("never uses --mirror, and no command holds a user name, a credential, or a token", async () => {
		const ensureMirror = await loadEnsureMirror();
		const { git, calls } = recording();
		await ensureMirror(git, { reposRoot: REPOS, repo: REPO, exists: never });
		expect(calls.length).toBeGreaterThan(0);
		for (const args of calls) {
			expect(args, args.join(" ")).not.toContain("--mirror");
			for (const arg of args) expect(arg, arg).not.toMatch(/@|x-access-token|ghp_/);
		}
	});

	it("reads the default branch from the HEAD of the bare mirror", async () => {
		const ensureMirror = await loadEnsureMirror();
		const { git } = recording((args) => (args.includes("symbolic-ref") ? { stdout: "trunk\n" } : {}));
		const result = await ensureMirror(git, { reposRoot: REPOS, repo: REPO, exists: existing(MIRROR) });
		expect(result).toEqual({ mirror: MIRROR, defaultBranch: "trunk" });
	});

	it("throws an error that names the clone and its stderr when the clone fails", async () => {
		const ensureMirror = await loadEnsureMirror();
		const { git } = recording((args) => (args[0] === "clone" ? { code: 128, stderr: "fatal: repository not found" } : {}));
		await expect(ensureMirror(git, { reposRoot: REPOS, repo: REPO, exists: never })).rejects.toThrow(/clone[\s\S]*fatal: repository not found/);
	});

	it("throws an error that names the fetch and its stderr when the fetch fails, and reads no default branch", async () => {
		const ensureMirror = await loadEnsureMirror();
		const { git, calls } = recording((args) => (args.includes("fetch") ? { code: 1, stderr: "fatal: unable to access" } : {}));
		await expect(ensureMirror(git, { reposRoot: REPOS, repo: REPO, exists: existing(MIRROR) })).rejects.toThrow(/fetch[\s\S]*fatal: unable to access/);
		expect(calls.some((args) => args.includes("symbolic-ref"))).toBe(false);
	});
});

describe("addWorktree with a fake git", () => {
	it("adds a worktree on the branch, from origin/<default branch>, in the work folder", async () => {
		const addWorktree = await loadAddWorktree();
		const { git, calls } = recording();
		await addWorktree(git, { mirror: MIRROR, workDir: "/jobs/team-lead-1/work", branch: "pl/team-lead-1", defaultBranch: "main" });
		expect(calls).toHaveLength(1);
		const [args] = calls;
		expect(args?.slice(0, 4)).toEqual(["-C", MIRROR, "worktree", "add"]);
		expect(args?.[args.indexOf("-b") + 1]).toBe("pl/team-lead-1");
		expect(args).toEqual(expect.arrayContaining(["/jobs/team-lead-1/work"]));
		expect(args?.at(-1)).toBe("origin/main");
	});

	it("throws an error that names the worktree command when git refuses it", async () => {
		const addWorktree = await loadAddWorktree();
		const { git } = recording(() => ({ code: 128, stderr: "fatal: 'pl/team-lead-1' already exists" }));
		await expect(addWorktree(git, { mirror: MIRROR, workDir: "/jobs/t/work", branch: "pl/team-lead-1", defaultBranch: "main" })).rejects.toThrow(/worktree[\s\S]*already exists/);
	});
});

describe("ensureMirror and addWorktree with real git", () => {
	let dir: string;
	let seed: string;
	let upstream: string;
	let reposRoot: string;
	let mirror: string;

	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), "repo-mirror-"));
		seed = join(dir, "seed");
		upstream = join(dir, "upstream.git");
		reposRoot = join(dir, "repos");
		mirror = join(reposRoot, "acme", "app.git");
		await setup(["init", "-q", "-b", "main", seed]);
		await writeFile(join(seed, "README.md"), "the upstream readme\n");
		await setup(["-C", seed, "add", "README.md"]);
		await setup(["-C", seed, "commit", "-q", "-m", "first"]);
		await setup(["clone", "-q", "--bare", seed, upstream]);
	});

	afterEach(async () => {
		await rm(dir, { recursive: true, force: true });
	});

	it("clones the upstream as a bare mirror on the first start, and names its default branch main", async () => {
		const ensureMirror = await loadEnsureMirror();
		const result = await ensureMirror(localGit(upstream), { reposRoot, repo: REPO, exists });
		expect(result).toEqual({ mirror, defaultBranch: "main" });
		expect(await setup(["-C", mirror, "rev-parse", "--is-bare-repository"])).toBe("true");
	});

	it("a later start fetches the new upstream commit into refs/remotes/origin", async () => {
		const ensureMirror = await loadEnsureMirror();
		const local = localGit(upstream);
		await ensureMirror(local, { reposRoot, repo: REPO, exists });
		const next = await pushCommit(seed, upstream, "CHANGELOG.md", "second\n");
		await ensureMirror(local, { reposRoot, repo: REPO, exists });
		expect(await setup(["-C", mirror, "rev-parse", "refs/remotes/origin/main"])).toBe(next);
	});

	it("a fetch leaves another job's local pl/* branch and its unpushed commit as they were", async () => {
		const ensureMirror = await loadEnsureMirror();
		const addWorktree = await loadAddWorktree();
		const local = localGit(upstream);
		const jobA = join(dir, "jobs", "a", "work");
		const jobB = join(dir, "jobs", "b", "work");
		await mkdir(jobA, { recursive: true });
		await mkdir(jobB, { recursive: true });
		const first = await ensureMirror(local, { reposRoot, repo: REPO, exists });
		await addWorktree(local, { mirror, workDir: jobA, branch: "pl/job-a", defaultBranch: first.defaultBranch });
		await writeFile(join(jobA, "unpushed.txt"), "the work of job a\n");
		await setup(["-C", jobA, "add", "unpushed.txt"]);
		await setup(["-C", jobA, "commit", "-q", "-m", "job a work"]);
		const unpushed = await setup(["-C", jobA, "rev-parse", "HEAD"]);
		await pushCommit(seed, upstream, "NEWS.md", "news\n");
		const second = await ensureMirror(local, { reposRoot, repo: REPO, exists });
		await addWorktree(local, { mirror, workDir: jobB, branch: "pl/job-b", defaultBranch: second.defaultBranch });
		expect(await setup(["-C", mirror, "rev-parse", "refs/heads/pl/job-a"])).toBe(unpushed);
		expect(await setup(["-C", mirror, "cat-file", "-t", unpushed])).toBe("commit");
		expect(await setup(["-C", jobA, "rev-parse", "--abbrev-ref", "HEAD"])).toBe("pl/job-a");
		expect(await setup(["-C", jobB, "rev-parse", "--abbrev-ref", "HEAD"])).toBe("pl/job-b");
	});

	it("a worktree is on its branch and holds the files of origin's default branch", async () => {
		const ensureMirror = await loadEnsureMirror();
		const addWorktree = await loadAddWorktree();
		const local = localGit(upstream);
		const { defaultBranch } = await ensureMirror(local, { reposRoot, repo: REPO, exists });
		const work = join(dir, "jobs", "one", "work");
		await mkdir(work, { recursive: true });
		await addWorktree(local, { mirror, workDir: work, branch: "pl/team-lead-1", defaultBranch });
		expect(await setup(["-C", work, "rev-parse", "--abbrev-ref", "HEAD"])).toBe("pl/team-lead-1");
		expect(await readFile(join(work, "README.md"), "utf8")).toBe("the upstream readme\n");
	});

	it("the mirror's config and packed-refs hold no token, and its remote URL is the plain one", async () => {
		const ensureMirror = await loadEnsureMirror();
		const addWorktree = await loadAddWorktree();
		const local = localGit(upstream, { GH_TOKEN: TOKEN, GITHUB_TOKEN: TOKEN, GITHUB_PERSONAL_ACCESS_TOKEN: TOKEN });
		const { defaultBranch } = await ensureMirror(local, { reposRoot, repo: REPO, exists });
		const work = join(dir, "jobs", "one", "work");
		await mkdir(work, { recursive: true });
		await addWorktree(local, { mirror, workDir: work, branch: "pl/team-lead-1", defaultBranch });
		expect(await readFile(join(mirror, "config"), "utf8")).not.toContain(TOKEN);
		expect(await readFile(join(mirror, "packed-refs"), "utf8").catch(() => "")).not.toContain(TOKEN);
		expect(await setup(["-C", mirror, "config", "remote.origin.url"])).toBe(UPSTREAM);
	});
});
