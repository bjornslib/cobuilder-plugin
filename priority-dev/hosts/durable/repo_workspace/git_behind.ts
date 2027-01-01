import { existsSync } from "node:fs";
import { bindGit, localGit, resolveDefaultBranch, type BoundGit, type GitRun } from "./git_push.ts";

/** Result of checking how many commits `HEAD` is behind a target ref. */
export type BehindCheck = { branch: string; behindBy: number; notice: string };

function branchNameOf(targetRef: string): string {
	return targetRef.replace(/^refs\/remotes\/origin\//, "").replace(/^origin\//, "");
}

/**
 * Format a single-line notice telling a team lead how many commits behind `branch` it is.
 * Returns `""` when `behindBy <= 0` or not finite.
 */
export function behindNotice(o: { branch: string; behindBy: number }): string {
	if (!Number.isFinite(o.behindBy) || o.behindBy <= 0) return "";
	const count = Math.floor(o.behindBy);
	if (count <= 0) return "";
	const branch = o.branch.replace(/[\r\n]+/g, " ").trim();
	return `Behind ${branch} by ${count} ${count === 1 ? "commit" : "commits"}.`;
}

/**
 * Count commits reachable from `targetRef` that are not in `HEAD`. Optionally runs a non-fatal
 * `git fetch origin` first (default when `fetch !== false`). Returns `null` when up to date or
 * when `targetRef` cannot be resolved. Never executes `git merge` or `git rebase`.
 */
export async function commitsBehind(o: {
	git?: GitRun;
	workDir?: string;
	targetRef: string;
	branch?: string;
	fetch?: boolean;
}): Promise<BehindCheck | null> {
	const git = o.git ?? (o.workDir !== undefined ? localGit(o.workDir) : undefined);
	if (git === undefined) return null;
	const run = bindGit(git, o.workDir);
	if (o.fetch !== false) await run(["fetch", "--quiet", "origin"]).catch(() => undefined);
	const countRes = await run(["rev-list", "--count", `HEAD..${o.targetRef}`]);
	if (countRes.code !== 0) return null;
	const behindBy = Number.parseInt(countRes.stdout.trim(), 10);
	if (!Number.isFinite(behindBy) || behindBy <= 0) return null;
	const branch = o.branch ?? branchNameOf(o.targetRef);
	return { branch, behindBy, notice: behindNotice({ branch, behindBy }) };
}

async function siblingRefs(run: BoundGit, childId?: string): Promise<string[]> {
	const currentRes = await run(["branch", "--show-current"]);
	const currentBranch = currentRes.code === 0 ? currentRes.stdout.trim() : "";
	const ownOriginRef = childId ? `origin/pl/${childId}` : "";
	const currentOriginRef = currentBranch ? `origin/${currentBranch}` : "";
	const listed = await run(["for-each-ref", "--format=%(refname:short)", "refs/remotes/origin/pl"]);
	if (listed.code !== 0) return [];
	return listed.stdout
		.split("\n")
		.map((line) => line.trim())
		.filter((ref) => ref !== "" && ref !== ownOriginRef && ref !== currentOriginRef);
}

/**
 * Fetch `origin` (non-fatally) and return one-line `behindNotice` strings for the default branch
 * and any sibling `origin/pl/*` (or explicit `targetRefs`) ahead of `HEAD`. Returns `[]` when up
 * to date, missing `workFolder`, non-git, or lacking an `origin` remote. Never merges or rebases.
 */
export async function behindNoticesForLead(
	workFolder: string | undefined,
	childId?: string,
	opts?: { git?: GitRun; targetRefs?: string[] },
): Promise<string[]> {
	if (workFolder === undefined || workFolder === "" || !existsSync(workFolder)) return [];
	const git = opts?.git ?? localGit(workFolder);
	const run = bindGit(git, workFolder);
	try {
		const inside = await run(["rev-parse", "--is-inside-work-tree"]);
		if (inside.code !== 0 || inside.stdout.trim() !== "true") return [];
		const origin = await run(["remote", "get-url", "origin"]);
		if (origin.code !== 0 || origin.stdout.trim() === "") return [];
		await run(["fetch", "--quiet", "origin"]).catch(() => undefined);
		const defaultBranch = await resolveDefaultBranch(run);
		const refs = new Set<string>([`origin/${defaultBranch}`, ...(await siblingRefs(run, childId)), ...(opts?.targetRefs ?? [])]);
		const notices: string[] = [];
		for (const targetRef of refs) {
			const check = await commitsBehind({ git, workDir: workFolder, targetRef, fetch: false });
			if (check !== null && check.notice !== "") notices.push(check.notice);
		}
		return notices;
	} catch {
		return [];
	}
}
