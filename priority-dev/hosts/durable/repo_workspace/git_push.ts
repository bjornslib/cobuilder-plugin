import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { posix } from "node:path";
import { promisify } from "node:util";
import type { GitResult } from "./repo_mirror.ts";
import { scanCommitDiff, type SecretFinding } from "./secret_scan.ts";

const execFileAsync = promisify(execFile);

/** Runs ONE git command with optional working directory and environment overrides. */
export type GitRun = (args: string[], o?: { cwd?: string; env?: Record<string, string> }) => Promise<GitResult>;

export type PushOutcome =
	| { state: "pushed"; branch: string; commits: number }
	| { state: "nothing" }
	| { state: "blocked-secret"; findings: SecretFinding[] }
	| { state: "refused-main"; branch: string };

export type BoundGit = (args: string[], env?: Record<string, string>) => Promise<GitResult>;

export function bindGit(git: GitRun, workDir?: string): BoundGit {
	return (args, env) => {
		const fullArgs = workDir === undefined ? args : ["-C", workDir, ...args];
		if (workDir === undefined && env === undefined) return git(fullArgs);
		return git(fullArgs, { ...(workDir === undefined ? {} : { cwd: workDir }), ...(env === undefined ? {} : { env }) });
	};
}

export function localGit(workDir: string): GitRun {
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
			return { code: typeof failed.code === "number" ? failed.code : 1, stdout: failed.stdout ?? "", stderr: failed.stderr ?? "" };
		}
	};
}

function normalizeBranch(raw: string): string {
	return posix.normalize(raw.replace(/^refs\/heads\//, "")).replace(/^\/+/, "");
}

function isUnsafeBranch(branch: string, defaultBranch: string): boolean {
	if (branch === "main" || branch === "master" || branch === defaultBranch) return true;
	return !branch.startsWith("pl/") || branch.length <= 3 || branch.includes("..");
}

async function resolveBase(run: BoundGit, branch: string, defaultBranch: string): Promise<string | null> {
	const remoteRef = `refs/remotes/origin/${branch}`;
	if ((await run(["rev-parse", "--verify", "--quiet", remoteRef])).code === 0) return remoteRef;
	const ls = await run(["ls-remote", "--heads", "origin", `refs/heads/${branch}`]);
	if (ls.code === 0 && ls.stdout.trim() !== "") {
		const sha = ls.stdout.trim().split(/\s+/)[0];
		if (sha && (await run(["cat-file", "-e", `${sha}^{commit}`])).code === 0) return sha;
	}
	for (const candidate of [`refs/remotes/origin/${defaultBranch}`, `refs/heads/${defaultBranch}`, defaultBranch, "origin/HEAD", "main", "master"]) {
		if ((await run(["rev-parse", "--verify", "--quiet", candidate])).code === 0) return candidate;
	}
	return null;
}

export async function resolveDefaultBranch(run: BoundGit): Promise<string> {
	const sym = await run(["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
	if (sym.code === 0) {
		const name = sym.stdout.trim().replace(/^origin\//, "");
		if (name !== "") return name;
	}
	for (const candidate of ["main", "master"]) {
		if ((await run(["rev-parse", "--verify", "--quiet", `refs/remotes/origin/${candidate}`])).code === 0) return candidate;
		if ((await run(["rev-parse", "--verify", "--quiet", candidate])).code === 0) return candidate;
	}
	return "main";
}

/**
 * Push unpushed commits of a team lead to `refs/heads/pl/<childId>` after scanning unpushed
 * commit diffs for secrets. Refuses pushes targeting `main`, `master`, `defaultBranch`, or any
 * branch outside `pl/`. Aborts without transferring objects if any secret is found.
 */
export async function pushLeadBranch(o: {
	git: GitRun;
	childId: string;
	defaultBranch: string;
	scan: (diffText: string) => SecretFinding[];
	workDir?: string;
	targetBranch?: string;
}): Promise<PushOutcome> {
	const branch = normalizeBranch(o.targetBranch ?? `pl/${o.childId}`);
	if (isUnsafeBranch(branch, o.defaultBranch)) return { state: "refused-main", branch };
	const run = bindGit(o.git, o.workDir);
	const headRes = await run(["rev-parse", "--verify", "HEAD"]);
	if (headRes.code !== 0) return { state: "nothing" };
	const headSha = headRes.stdout.trim();
	const base = await resolveBase(run, branch, o.defaultBranch);
	if (base === null) return { state: "nothing" };
	const countRes = await run(["rev-list", "--count", `${base}..HEAD`]);
	if (countRes.code !== 0) return { state: "nothing" };
	const commits = Number.parseInt(countRes.stdout.trim(), 10);
	if (!Number.isFinite(commits) || commits <= 0) return { state: "nothing" };
	const diffRes = await run(["log", "-p", "--no-color", `${base}..HEAD`]);
	if (diffRes.code !== 0) throw new Error(`git log failed (${diffRes.code}): ${diffRes.stderr.trim()}`);
	const findings = o.scan(diffRes.stdout);
	if (findings.length > 0) return { state: "blocked-secret", findings };
	const pushRes = await run(["push", "origin", `HEAD:refs/heads/${branch}`]);
	if (pushRes.code !== 0) throw new Error(`git push failed (${pushRes.code}): ${pushRes.stderr.trim()}`);
	const remoteRef = `refs/remotes/origin/${branch}`;
	const tracked = await run(["rev-parse", "--verify", "--quiet", remoteRef]);
	if (tracked.code !== 0 || tracked.stdout.trim() !== headSha) await run(["update-ref", remoteRef, headSha]);
	return { state: "pushed", branch, commits };
}

/**
 * Push clean unpushed commits from `workFolder` to `pl/<childId>`, resolving `defaultBranch`
 * from `origin/HEAD` (or `main`/`master`). Safely returns `{ state: "nothing" }` if `workFolder`
 * is missing, non-git, or has no `origin` remote.
 */
export async function pushLeadWork(workFolder: string | undefined, childId: string, knownSecrets: readonly string[]): Promise<PushOutcome> {
	if (workFolder === undefined || workFolder === "" || !existsSync(workFolder)) return { state: "nothing" };
	const git = localGit(workFolder);
	const run = bindGit(git, workFolder);
	const inside = await run(["rev-parse", "--is-inside-work-tree"]);
	if (inside.code !== 0 || inside.stdout.trim() !== "true") return { state: "nothing" };
	const origin = await run(["remote", "get-url", "origin"]);
	if (origin.code !== 0 || origin.stdout.trim() === "") return { state: "nothing" };
	const defaultBranch = await resolveDefaultBranch(run);
	return pushLeadBranch({
		git,
		childId,
		defaultBranch,
		scan: (diffText) => scanCommitDiff(diffText, knownSecrets),
		workDir: workFolder,
	});
}
