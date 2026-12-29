import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { commitFile, localGit, makeRemote, setup } from "../test_support/local_git_remote.ts";
import { loadCloneJob, loadEnsureMirror, type GitRun, type RepoRef } from "../test_support/repo_workspace_modules.ts";

// Slice 29, Two team leads, one repo: two jobs start on one repo at the same moment. A job's start is what the route runs: ensureMirror,
// then its work folder, then cloneJob on `pl/<childId>`. Real git runs on a local bare remote, rewritten from the GitHub URL.

const REPO: RepoRef = { owner: "acme", name: "app" };
const exists = (path: string) => stat(path).then(() => true, () => false);

describe("two jobs that start on one repo at the same moment", () => {
	let dir: string;
	let seed: string;
	let upstream: string;
	let reposRoot: string;
	let mirror: string;
	let workA: string;
	let workB: string;
	let run: GitRun;

	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), "two-jobs-"));
		({ seed, upstream } = await makeRemote(dir));
		reposRoot = join(dir, "repos");
		mirror = join(reposRoot, ".host", "acme", "app.git");
		workA = join(dir, "jobs", "A", "work");
		workB = join(dir, "jobs", "B", "work");
		run = localGit(upstream);
	});

	afterEach(async () => {
		await rm(dir, { recursive: true, force: true });
	});

	/** One job's start, as the route runs it: the mirror, then the work folder, then the job's clone on `pl/<childId>`. */
	async function startJob(git: GitRun, childId: string, work: string): Promise<void> {
		const ensureMirror = await loadEnsureMirror();
		const cloneJob = await loadCloneJob();
		const { defaultBranch } = await ensureMirror(git, { reposRoot, repo: REPO, exists });
		await mkdir(work, { recursive: true });
		await cloneJob(git, { mirror, workDir: work, branch: `pl/${childId}`, defaultBranch, url: "https://github.com/acme/app.git" });
	}

	/** Start job A and job B at the same moment. Both starts must succeed. */
	async function startBoth(git: GitRun): Promise<void> {
		const results = await Promise.allSettled([startJob(git, "A", workA), startJob(git, "B", workB)]);
		expect(results.map((result) => result.status), "both jobs start").toEqual(["fulfilled", "fulfilled"]);
	}

	it("clones the mirror once, and gives each job a clone on its own branch", async () => {
		const clones: string[][] = [];
		const counting: GitRun = (args, o) => {
			if (args.includes("clone") && args.includes("--bare")) clones.push(args);
			return run(args, o);
		};
		await startBoth(counting);
		expect(clones, "one clone of the mirror").toHaveLength(1);
		expect(await setup(["-C", workA, "rev-parse", "--abbrev-ref", "HEAD"])).toBe("pl/A");
		expect(await setup(["-C", workB, "rev-parse", "--abbrev-ref", "HEAD"])).toBe("pl/B");
	});

	it("each job pushes its own branch, and after a fetch the mirror holds both, each with only its own file", async () => {
		await startBoth(run);
		await commitFile(workA, "a.txt", "the work of job A\n");
		await commitFile(workB, "b.txt", "the work of job B\n");
		for (const work of [workA, workB]) {
			const pushed = await run(["-C", work, "push", "origin", "HEAD"]);
			expect(pushed.code, pushed.stderr).toBe(0);
		}
		const fetched = await run(["-C", mirror, "fetch", "--prune", "origin"]);
		expect(fetched.code, fetched.stderr).toBe(0);
		expect(await setup(["-C", mirror, "for-each-ref", "--format=%(refname)", "refs/remotes/origin/pl/"])).toBe("refs/remotes/origin/pl/A\nrefs/remotes/origin/pl/B");
		const filesA = (await setup(["-C", mirror, "ls-tree", "--name-only", "refs/remotes/origin/pl/A"])).split("\n");
		const filesB = (await setup(["-C", mirror, "ls-tree", "--name-only", "refs/remotes/origin/pl/B"])).split("\n");
		expect(filesA, "branch pl/A holds its own file").toContain("a.txt");
		expect(filesA, "branch pl/A holds no file of job B").not.toContain("b.txt");
		expect(filesB, "branch pl/B holds its own file").toContain("b.txt");
		expect(filesB, "branch pl/B holds no file of job A").not.toContain("a.txt");
		expect(await exists(join(workA, "b.txt")), "job A's work folder holds no file of job B").toBe(false);
		expect(await exists(join(workB, "a.txt")), "job B's work folder holds no file of job A").toBe(false);
	});

	it("a later job's start leaves an earlier job's clone, uncommitted file, and local commit as they were", async () => {
		await startJob(run, "A", workA);
		const commit = await commitFile(workA, "a.txt", "the work of job A\n");
		await writeFile(join(workA, "scratch.txt"), "not yet committed\n");
		const before = await setup(["-C", workA, "status", "--porcelain"]);
		await commitFile(seed, "NEWS.md", "news\n");
		await setup(["-C", seed, "push", "-q", upstream, "main"]);
		await startJob(run, "B", workB);
		expect(await setup(["-C", workA, "rev-parse", "HEAD"])).toBe(commit);
		expect(await setup(["-C", workA, "rev-parse", "refs/heads/pl/A"])).toBe(commit);
		expect(await setup(["-C", workA, "rev-parse", "--abbrev-ref", "HEAD"])).toBe("pl/A");
		expect(await setup(["-C", workA, "status", "--porcelain"])).toBe(before);
		expect(await readFile(join(workA, "scratch.txt"), "utf8")).toBe("not yet committed\n");
	});
});
