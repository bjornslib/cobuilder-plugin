import { chmod, mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { commitFile, localGit, makeRemote, setup, UPSTREAM } from "../test_support/local_git_remote.ts";
import { loadCloneJob, loadEnsureMirror, type GitRun, type RepoRef } from "../test_support/repo_workspace_modules.ts";

// openrig-borrowings slice 8, Each repo job has its own clone: a hook or a setting that one job writes never runs for another, and no job
// shares a file with the mirror. Real git runs on a local bare remote, rewritten from the GitHub URL.

const REPO: RepoRef = { owner: "acme", name: "app" };
const exists = (path: string) => stat(path).then(() => true, () => false);
const textOf = (path: string) => readFile(path, "utf8").catch(() => "");

let dir: string;
let seed: string;
let upstream: string;
let reposRoot: string;
let canary: string;
let git: GitRun;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "clone-isolation-"));
	({ seed, upstream } = await makeRemote(dir));
	reposRoot = join(dir, "repos");
	canary = join(dir, "canary");
	git = localGit(upstream);
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

/** One job's start, as the route runs it: the mirror, then the work folder, then the job's own clone on `pl/<id>`. */
async function startJob(id: string): Promise<{ work: string; mirror: string }> {
	const ensureMirror = await loadEnsureMirror();
	const cloneJob = await loadCloneJob();
	const { mirror, defaultBranch } = await ensureMirror(git, { reposRoot, repo: REPO, exists });
	const work = join(dir, "jobs", id, "work");
	await mkdir(work, { recursive: true });
	await cloneJob(git, { mirror, workDir: work, branch: `pl/${id}`, defaultBranch, url: UPSTREAM });
	return { work, mirror };
}

/** Write hooks where git of the job at `work` looks for them, or in `folder`. Each hook adds its name to the canary. */
async function plantHooks(work: string, folder?: string): Promise<void> {
	const hooks = folder ?? (await setup(["-C", work, "rev-parse", "--path-format=absolute", "--git-path", "hooks"]));
	await mkdir(hooks, { recursive: true });
	for (const name of ["pre-commit", "post-checkout", "reference-transaction", "pre-push"]) {
		await writeFile(join(hooks, name), `#!/bin/sh\necho ${name} >> "${canary}"\n`);
		await chmod(join(hooks, name), 0o755);
	}
}

/** Commit one file in the job's clone and push its branch, as a team lead does. */
async function commitAndPush(work: string, file: string): Promise<string> {
	const head = await commitFile(work, file, `${file}\n`);
	const pushed = await git(["-C", work, "push", "origin", "HEAD"]);
	expect(pushed.code, pushed.stderr).toBe(0);
	return head;
}

/** The files under `folder`, at any depth. */
async function filesUnder(folder: string): Promise<string[]> {
	const entries = await readdir(folder, { recursive: true, withFileTypes: true });
	return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
}

describe("what job A writes in its git folder", () => {
	it("a hook of job A does not run when job B starts, commits, or pushes, and it does run for job A", async () => {
		const a = await startJob("A");
		await plantHooks(a.work);
		const b = await startJob("B");
		await commitAndPush(b.work, "b.txt");
		expect(await textOf(canary), "no hook of job A ran for job B").toBe("");
		await commitFile(a.work, "a.txt", "a\n");
		expect(await textOf(canary), "positive control: the planted hook is a real hook for job A").toContain("pre-commit");
	});

	it("a core.hooksPath that job A sets does not run for job B, and it does run for job A", async () => {
		const a = await startJob("A");
		const planted = join(dir, "planted-hooks");
		await plantHooks(a.work, planted);
		await setup(["-C", a.work, "config", "core.hooksPath", planted]);
		const b = await startJob("B");
		await commitAndPush(b.work, "b.txt");
		expect(await textOf(canary), "the hooks path of job A did not reach job B").toBe("");
		expect((await git(["-C", b.work, "config", "--get", "core.hooksPath"])).code, "job B has no hooks path").not.toBe(0);
		await commitFile(a.work, "a.txt", "a\n");
		expect(await textOf(canary), "positive control: job A itself uses its hooks path").toContain("pre-commit");
	});

	it("a push URL that job A sets does not redirect the push of job B", async () => {
		const a = await startJob("A");
		const evil = join(dir, "evil.git");
		await setup(["init", "-q", "--bare", evil]);
		await setup(["-C", a.work, "config", "remote.origin.pushurl", evil]);
		const b = await startJob("B");
		await commitAndPush(b.work, "b.txt");
		expect(await setup(["-C", evil, "for-each-ref"]), "nothing of job B went to the URL of job A").toBe("");
		expect(await setup(["-C", upstream, "for-each-ref", "--format=%(refname)", "refs/heads/pl/"])).toBe("refs/heads/pl/B");
		await commitAndPush(a.work, "a.txt");
		expect(await setup(["-C", evil, "for-each-ref", "--format=%(refname)"]), "positive control: job A's own push goes there").toBe("refs/heads/pl/A");
	});
});

describe("the clone of a job", () => {
	it("is on its own branch, has the GitHub URL as origin, and keeps no setting that names the mirror", async () => {
		const { work, mirror } = await startJob("A");
		expect(await setup(["-C", work, "rev-parse", "--abbrev-ref", "HEAD"])).toBe("pl/A");
		expect(await setup(["-C", work, "config", "--get", "remote.origin.url"])).toBe(UPSTREAM);
		expect(await setup(["-C", work, "rev-parse", "--path-format=absolute", "--git-common-dir"]), "its git folder is its own").toBe(
			await setup(["-C", work, "rev-parse", "--path-format=absolute", "--git-dir"]),
		);
		expect(await textOf(join(work, ".git", "config"))).not.toContain(mirror);
	});

	it("shares no hard link with the mirror, and still reads all of its objects when the mirror is gone", async () => {
		const { work, mirror } = await startJob("A");
		const objects = await filesUnder(join(work, ".git", "objects"));
		expect(objects.length, "the clone holds objects of its own").toBeGreaterThan(0);
		for (const file of [...objects, ...(await filesUnder(join(mirror, "objects")))]) expect((await stat(file)).nlink, file).toBe(1);
		await rm(mirror, { recursive: true, force: true });
		const check = await git(["-C", work, "fsck", "--full"]);
		expect(check.code, check.stderr).toBe(0);
		expect(await setup(["-C", work, "show", "HEAD:README.md"])).toBe("the upstream readme");
	});

	it("sees the remote heads that are newer than the first clone of the mirror", async () => {
		await startJob("A");
		const head = await commitFile(seed, "NEWS.md", "news\n");
		await setup(["-C", seed, "push", "-q", upstream, "main", "main:feature"]);
		const { work } = await startJob("B");
		expect(await setup(["-C", work, "rev-parse", "HEAD"]), "job B starts at the new head of main").toBe(head);
		expect(await setup(["-C", work, "rev-parse", "refs/remotes/origin/main"])).toBe(head);
		expect(await setup(["-C", work, "rev-parse", "refs/remotes/origin/feature"]), "a branch made after the mirror").toBe(head);
	});

	it("does not show a branch that the remote deleted as origin/<name>", async () => {
		await setup(["-C", seed, "push", "-q", upstream, "main:gone"]);
		const a = await startJob("A");
		expect((await git(["-C", a.work, "rev-parse", "--verify", "-q", "refs/remotes/origin/gone"])).code, "positive control: the branch is there before").toBe(0);
		await setup(["-C", upstream, "branch", "-q", "-D", "gone"]);
		const b = await startJob("B");
		expect(await setup(["-C", b.work, "for-each-ref", "--format=%(refname)", "refs/remotes/origin/gone"])).toBe("");
		expect((await git(["-C", b.work, "rev-parse", "--verify", "-q", "refs/remotes/origin/main"])).code, "the other heads stay").toBe(0);
	});

	it("starts at the default branch that the call names, not at the branch that the mirror has checked out", async () => {
		const ensureMirror = await loadEnsureMirror();
		const cloneJob = await loadCloneJob();
		await setup(["-C", seed, "checkout", "-q", "-b", "trunk"]);
		const head = await commitFile(seed, "TRUNK.md", "trunk\n");
		await setup(["-C", seed, "push", "-q", upstream, "trunk"]);
		const { mirror } = await ensureMirror(git, { reposRoot, repo: REPO, exists });
		const work = join(dir, "jobs", "A", "work");
		await mkdir(work, { recursive: true });
		await cloneJob(git, { mirror, workDir: work, branch: "pl/A", defaultBranch: "trunk", url: UPSTREAM });
		expect(await setup(["-C", work, "rev-parse", "HEAD"])).toBe(head);
	});

	it("pushes its branch to the remote", async () => {
		const { work } = await startJob("A");
		const head = await commitAndPush(work, "a.txt");
		expect(await setup(["-C", upstream, "rev-parse", "refs/heads/pl/A"])).toBe(head);
	});
});

describe("the mirror of the host", () => {
	it("sits under <reposRoot>/.host, and a job's commit and settings never reach it", async () => {
		const { work, mirror } = await startJob("A");
		expect(mirror).toBe(join(reposRoot, ".host", "acme", "app.git"));
		await setup(["-C", work, "config", "core.fsmonitor", "/bin/false"]);
		const commit = await commitFile(work, "a.txt", "a\n");
		expect((await git(["-C", mirror, "cat-file", "-e", commit])).code, "the commit of the job is not in the mirror").not.toBe(0);
		expect(await textOf(join(mirror, "config"))).not.toContain("fsmonitor");
		expect(await exists(join(mirror, "worktrees")), "the mirror has no worktree").toBe(false);
	});

	it("an old mirror at <reposRoot>/<owner>/<name>.git is left alone: no hook of it runs, and the job does not use it", async () => {
		const old = join(reposRoot, "acme", "app.git");
		await mkdir(join(reposRoot, "acme"), { recursive: true });
		await setup(["clone", "-q", "--bare", upstream, old]);
		await setup(["-C", old, "remote", "set-url", "origin", UPSTREAM]);
		await setup(["-C", old, "config", "remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*"]);
		await plantHooks(old, join(old, "hooks"));
		await commitFile(seed, "NEWS.md", "news\n");
		await setup(["-C", seed, "push", "-q", upstream, "main"]);
		const before = await setup(["-C", old, "for-each-ref"]);
		const { work } = await startJob("A");
		expect(await textOf(canary), "no hook of the old mirror ran").toBe("");
		expect(await setup(["-C", old, "for-each-ref"])).toBe(before);
		expect(await textOf(join(work, "NEWS.md"))).toBe("news\n");
		const fetched = await git(["-C", old, "fetch", "origin"]);
		expect(fetched.code, fetched.stderr).toBe(0);
		expect(await textOf(canary), "positive control: the old mirror's hook is real").toContain("reference-transaction");
	});
});
