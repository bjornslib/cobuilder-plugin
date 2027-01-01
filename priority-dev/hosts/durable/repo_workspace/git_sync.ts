import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import type { GitResult } from "./repo_mirror.ts";

export { pushLeadBranch, pushLeadWork, type PushOutcome } from "./git_push.ts";

const execFileAsync = promisify(execFile);

/** Runs ONE git command with optional working directory and environment overrides. */
export type GitRun = (args: string[], o?: { cwd?: string; env?: Record<string, string> }) => Promise<GitResult>;

/** Metadata of a detached WIP snapshot stored under `refs/priority/wip/<childId>/<seq>`. */
export type WipSnapshot = { ref: string; treeHash: string; dirtyFiles: number };

const WIP_IDENTITY: Record<string, string> = {
	GIT_AUTHOR_NAME: "priority-wip",
	GIT_AUTHOR_EMAIL: "wip@priority.local",
	GIT_COMMITTER_NAME: "priority-wip",
	GIT_COMMITTER_EMAIL: "wip@priority.local",
};

type BoundGit = (args: string[], env?: Record<string, string>) => Promise<GitResult>;

function bindGit(git: GitRun, workDir?: string): BoundGit {
	return (args, env) => {
		const fullArgs = workDir === undefined ? args : ["-C", workDir, ...args];
		if (workDir === undefined && env === undefined) return git(fullArgs);
		return git(fullArgs, { ...(workDir === undefined ? {} : { cwd: workDir }), ...(env === undefined ? {} : { env }) });
	};
}

async function mustGit(run: BoundGit, args: string[], env?: Record<string, string>): Promise<string> {
	const result = await run(args, env);
	if (result.code !== 0) throw new Error(`git ${args.join(" ")} failed (${result.code}): ${result.stderr.trim()}`);
	return result.stdout;
}

async function resolveIndexPath(run: BoundGit, workDir?: string): Promise<string | null> {
	const abs = await run(["rev-parse", "--path-format=absolute", "--git-path", "index"]);
	if (abs.code === 0) return abs.stdout.trim();
	const rel = await run(["rev-parse", "--git-path", "index"]);
	if (rel.code !== 0) return null;
	const raw = rel.stdout.trim();
	if (workDir !== undefined) return resolve(workDir, raw);
	const top = await run(["rev-parse", "--show-toplevel"]);
	return top.code === 0 ? resolve(top.stdout.trim(), raw) : null;
}

function localGit(workDir: string): GitRun {
	return async (args, o) => {
		try {
			const { stdout, stderr } = await execFileAsync("git", args, {
				cwd: o?.cwd ?? workDir,
				env: o?.env === undefined ? process.env : { ...process.env, ...o.env },
				encoding: "utf8",
			});
			return { code: 0, stdout, stderr };
		} catch (error) {
			const failed = error as { code?: unknown; stdout?: string; stderr?: string };
			return {
				code: typeof failed.code === "number" ? failed.code : 1,
				stdout: failed.stdout ?? "",
				stderr: failed.stderr ?? "",
			};
		}
	};
}

async function nextWipSeq(git: GitRun, workDir: string, childId: string): Promise<number> {
	const prefix = `refs/priority/wip/${childId}/`;
	const listed = await git(["-C", workDir, "for-each-ref", "--format=%(refname)", `refs/priority/wip/${childId}`]);
	if (listed.code !== 0) return 1;
	let max = 0;
	for (const line of listed.stdout.split("\n")) {
		const ref = line.trim();
		if (!ref.startsWith(prefix)) continue;
		const seq = Number.parseInt(ref.slice(prefix.length), 10);
		if (Number.isFinite(seq) && seq > max) max = seq;
	}
	return max + 1;
}

/**
 * Capture all tracked, staged, and untracked non-ignored changes into a detached commit at
 * `refs/priority/wip/<childId>/<seq>` using a temporary `GIT_INDEX_FILE`. Returns `null` when
 * the working tree matches `HEAD` or has no `HEAD`/git repository. Never modifies `.git/index`,
 * `HEAD`, current branch, working tree, or stash list.
 */
export async function saveWip(o: { git: GitRun; childId: string; seq: number; workDir?: string }): Promise<WipSnapshot | null> {
	const run = bindGit(o.git, o.workDir);
	const headRes = await run(["rev-parse", "--verify", "HEAD"]);
	if (headRes.code !== 0) return null;
	const headCommit = headRes.stdout.trim();
	const headTreeRes = await run(["rev-parse", "--verify", "HEAD^{tree}"]);
	if (headTreeRes.code !== 0) return null;
	const headTree = headTreeRes.stdout.trim();
	const indexPath = await resolveIndexPath(run, o.workDir);
	if (indexPath === null) return null;

	const tmpDir = await mkdtemp(join(tmpdir(), "priority-wip-"));
	const tmpIndex = join(tmpDir, "index");
	try {
		if (existsSync(indexPath)) await copyFile(indexPath, tmpIndex);
		const indexEnv = { GIT_INDEX_FILE: tmpIndex };
		await mustGit(run, ["add", "-A"], indexEnv);
		const treeHash = (await mustGit(run, ["write-tree"], indexEnv)).trim();
		if (treeHash === headTree) return null;
		const diffOut = await mustGit(run, ["diff-index", "--cached", "--name-only", "-z", headCommit], indexEnv);
		const dirtyFiles = diffOut.split("\0").filter((entry) => entry.length > 0).length;
		const commitHash = (
			await mustGit(
				run,
				["commit-tree", treeHash, "-p", headCommit, "-m", `priority wip ${o.childId} #${o.seq}`],
				WIP_IDENTITY,
			)
		).trim();
		const ref = `refs/priority/wip/${o.childId}/${o.seq}`;
		await mustGit(run, ["update-ref", ref, commitHash]);
		return { ref, treeHash, dirtyFiles };
	} finally {
		await rm(tmpDir, { recursive: true, force: true });
	}
}

/**
 * Save a WIP snapshot for `childId` in `workFolder` using the next available sequence number under
 * `refs/priority/wip/<childId>/*`. Safely returns `null` if `workFolder` is missing or not a git repo.
 */
export async function saveLeadWip(workFolder: string | undefined, childId: string): Promise<WipSnapshot | null> {
	if (workFolder === undefined || workFolder === "" || !existsSync(workFolder)) return null;
	const git = localGit(workFolder);
	const inside = await git(["-C", workFolder, "rev-parse", "--is-inside-work-tree"]);
	if (inside.code !== 0 || inside.stdout.trim() !== "true") return null;
	try {
		const seq = await nextWipSeq(git, workFolder, childId);
		return await saveWip({ git, childId, seq, workDir: workFolder });
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		console.error(`WIP save for team lead ${childId} failed: ${message}`);
		return null;
	}
}
