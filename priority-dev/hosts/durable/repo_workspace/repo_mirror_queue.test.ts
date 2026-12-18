import { describe, expect, it } from "vitest";
import { loadAddWorktree, loadEnsureMirror, type GitRun, type RepoRef } from "../test_support/repo_workspace_modules.ts";

// Slice 29, Two team leads, one repo: the calls on one mirror run one after the other, so two jobs that start at the same moment
// clone once and add two worktrees. Calls on different mirrors run in parallel, and a failed call does not block the next one.
// The git here is a fake: each command yields a few turns before it answers, and the fake counts the commands that run at once.

const REPOS = "/srv/repos";
const REPO: RepoRef = { owner: "acme", name: "app" };
const OTHER: RepoRef = { owner: "acme", name: "lib" };
const MIRROR = "/srv/repos/acme/app.git";

/** A fake GitRun. `peak` gives the most commands that ran at once. A clone adds its mirror to `cloned`, and `clones` lists the clone commands. */
function fakeGit(o: { failFirst?: boolean } = {}) {
	let active = 0;
	let peak = 0;
	let failures = o.failFirst === true ? 1 : 0;
	const cloned = new Set<string>();
	const clones: string[][] = [];
	const git: GitRun = async (args) => {
		active += 1;
		peak = Math.max(peak, active);
		for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
		active -= 1;
		if (args.includes("clone")) {
			clones.push(args);
			cloned.add(args.at(-1) ?? "");
		}
		if (failures > 0) {
			failures -= 1;
			return { code: 128, stdout: "", stderr: "fatal: simulated failure" };
		}
		return { code: 0, stdout: "main\n", stderr: "" };
	};
	return { git, cloned, clones, peak: () => peak };
}

describe("calls on one mirror run one after the other", () => {
	it("two ensureMirror calls at once: one clone, and the second call only fetches", async () => {
		const ensureMirror = await loadEnsureMirror();
		const fake = fakeGit();
		const exists = async (path: string) => fake.cloned.has(path);
		await Promise.all([ensureMirror(fake.git, { reposRoot: REPOS, repo: REPO, exists }), ensureMirror(fake.git, { reposRoot: REPOS, repo: REPO, exists })]);
		expect(fake.clones, "one clone of the mirror").toHaveLength(1);
		expect(fake.peak(), "one git command at a time on the mirror").toBe(1);
	});

	it("an ensureMirror fetch and an addWorktree at once on one mirror do not overlap", async () => {
		const ensureMirror = await loadEnsureMirror();
		const addWorktree = await loadAddWorktree();
		const fake = fakeGit();
		await Promise.all([
			ensureMirror(fake.git, { reposRoot: REPOS, repo: REPO, exists: async () => true }),
			addWorktree(fake.git, { mirror: MIRROR, workDir: "/srv/jobs/A/work", branch: "pl/A", defaultBranch: "main" }),
		]);
		expect(fake.peak(), "one git command at a time on the mirror").toBe(1);
	});

	it("two addWorktree calls at once on one mirror do not overlap", async () => {
		const addWorktree = await loadAddWorktree();
		const fake = fakeGit();
		await Promise.all([
			addWorktree(fake.git, { mirror: MIRROR, workDir: "/srv/jobs/A/work", branch: "pl/A", defaultBranch: "main" }),
			addWorktree(fake.git, { mirror: MIRROR, workDir: "/srv/jobs/B/work", branch: "pl/B", defaultBranch: "main" }),
		]);
		expect(fake.peak(), "one git command at a time on the mirror").toBe(1);
	});
});

describe("calls on different mirrors run in parallel", () => {
	it("an ensureMirror of each of two repos overlaps", async () => {
		const ensureMirror = await loadEnsureMirror();
		const fake = fakeGit();
		await Promise.all([
			ensureMirror(fake.git, { reposRoot: REPOS, repo: REPO, exists: async () => true }),
			ensureMirror(fake.git, { reposRoot: REPOS, repo: OTHER, exists: async () => true }),
		]);
		expect(fake.peak(), "two mirrors work at once").toBe(2);
	});
});

describe("a failed call does not block the next one", () => {
	it("the call after a failed ensureMirror on the same mirror still runs and names the default branch", async () => {
		const ensureMirror = await loadEnsureMirror();
		const fake = fakeGit({ failFirst: true });
		const results = await Promise.allSettled([
			ensureMirror(fake.git, { reposRoot: REPOS, repo: REPO, exists: async () => true }),
			ensureMirror(fake.git, { reposRoot: REPOS, repo: REPO, exists: async () => true }),
		]);
		expect(results.map((result) => result.status), "one call fails, the other succeeds").toEqual(["rejected", "fulfilled"]);
		const succeeded = results[1];
		expect(succeeded?.status === "fulfilled" ? succeeded.value.defaultBranch : undefined).toBe("main");
	});
});
