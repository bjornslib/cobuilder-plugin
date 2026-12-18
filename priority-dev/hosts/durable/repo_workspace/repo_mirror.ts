import { posix } from "node:path";
import type { RepoRef } from "./repo_goal.ts";

export type GitResult = { code: number; stdout: string; stderr: string };
/** Runs ONE git command, given the arguments after `git`. */
export type GitRun = (args: string[], o?: { cwd?: string }) => Promise<GitResult>;

const FETCH_REFSPEC = "+refs/heads/*:refs/remotes/origin/*";

/** The last call queued on each mirror path. The calls on one mirror run one after the other in this process. */
const tails = new Map<string, Promise<void>>();

/** The shared bare mirror of `repo`: `reposRoot/owner/name.git`. */
export function mirrorPath(reposRoot: string, repo: RepoRef): string {
	return posix.join(reposRoot, repo.owner, `${repo.name}.git`);
}

/**
 * Run `call` after the calls already queued on `mirror`. A failed call does not block the next one, and an idle queue is dropped.
 */
function onMirror<T>(mirror: string, call: () => Promise<T>): Promise<T> {
	const result = (tails.get(mirror) ?? Promise.resolve()).then(call);
	const tail = result.then(() => undefined, () => undefined);
	tails.set(mirror, tail);
	void tail.then(() => {
		if (tails.get(mirror) === tail) tails.delete(mirror);
	});
	return result;
}

/** Run one git command and give its output. A non-zero code throws an error that names the command and its stderr. */
async function runGit(git: GitRun, args: string[]): Promise<string> {
	const result = await git(args);
	if (result.code !== 0) throw new Error(`git ${args.join(" ")} failed with code ${result.code}: ${result.stderr.trim()}`);
	return result.stdout;
}

/**
 * Make or update the shared mirror of `repo`. A missing mirror is cloned bare from the plain GitHub URL. Each start sets the remote-tracking
 * refspec and fetches with prune, so only `refs/remotes/origin/*` moves. The default branch is the HEAD of the bare mirror.
 * The call waits for the calls already queued on the same mirror.
 */
export function ensureMirror(git: GitRun, o: { reposRoot: string; repo: RepoRef; exists(path: string): Promise<boolean> }): Promise<{ mirror: string; defaultBranch: string }> {
	const mirror = mirrorPath(o.reposRoot, o.repo);
	return onMirror(mirror, async () => {
		const url = `https://github.com/${o.repo.owner}/${o.repo.name}.git`;
		if (!(await o.exists(mirror))) await runGit(git, ["clone", "--bare", url, mirror]);
		await runGit(git, ["-C", mirror, "config", "remote.origin.fetch", FETCH_REFSPEC]);
		await runGit(git, ["-C", mirror, "fetch", "--prune", "origin"]);
		const defaultBranch = (await runGit(git, ["-C", mirror, "symbolic-ref", "--short", "HEAD"])).trim();
		return { mirror, defaultBranch };
	});
}

/** Add a worktree of `mirror` in `workDir`, on a new `branch` that starts at `origin/<defaultBranch>`. The call waits for the calls queued on `mirror`. */
export function addWorktree(git: GitRun, o: { mirror: string; workDir: string; branch: string; defaultBranch: string }): Promise<void> {
	return onMirror(o.mirror, async () => {
		await runGit(git, ["-C", o.mirror, "worktree", "add", "-b", o.branch, o.workDir, `origin/${o.defaultBranch}`]);
	});
}
