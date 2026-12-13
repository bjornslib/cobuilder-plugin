import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

/** One commit of the scratch repo: its date (author and committer), the files it writes, and the branch it goes on (default main). */
export type RepoCommit = { at: string; files: Record<string, string>; branch?: string };

function git(cwd: string, args: string[], env: Record<string, string> = {}): string {
	const result = spawnSync("git", ["-c", "user.name=Scratch", "-c", "user.email=scratch@example.com", "-c", "commit.gpgsign=false", ...args], {
		cwd,
		encoding: "utf8",
		env: { ...process.env, ...env },
	});
	if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`);
	return result.stdout.trim();
}

/**
 * A scratch Git repo with commits at fixed dates. Each commit gets its sha in `shas`, in the order of `commits`. Main is checked out at the end.
 * A commit with a branch goes on that branch, which starts from the main commit before it.
 */
export function scratchRepo(commits: RepoCommit[]): { dir: string; shas: string[] } {
	const dir = mkdtempSync(join(tmpdir(), "scratch-repo-"));
	git(dir, ["init", "-q", "-b", "main"]);
	const shas: string[] = [];
	for (const commit of commits) {
		const branch = commit.branch ?? "main";
		if (branch !== "main") git(dir, ["checkout", "-q", "-B", branch]);
		for (const [name, text] of Object.entries(commit.files)) {
			mkdirSync(dirname(join(dir, name)), { recursive: true });
			writeFileSync(join(dir, name), text);
		}
		git(dir, ["add", "-A"]);
		git(dir, ["commit", "-q", "-m", `commit at ${commit.at}`], { GIT_AUTHOR_DATE: commit.at, GIT_COMMITTER_DATE: commit.at });
		shas.push(git(dir, ["rev-parse", "HEAD"]));
		if (branch !== "main") git(dir, ["checkout", "-q", "main"]);
	}
	return { dir, shas };
}

/** Everything about a repo that an inspection must leave as it was: HEAD, the status, the worktrees, the stash, and the refs. */
export function repoState(dir: string): Record<string, string> {
	return {
		head: git(dir, ["rev-parse", "HEAD"]),
		branch: git(dir, ["symbolic-ref", "HEAD"]),
		status: git(dir, ["status", "--porcelain=v1", "--untracked-files=all"]),
		worktrees: git(dir, ["worktree", "list", "--porcelain"]),
		stash: git(dir, ["stash", "list"]),
		refs: git(dir, ["for-each-ref"]),
	};
}

/** One stop in a session file: the entry id and its timestamp. */
export type SessionStop = { id: string; at: string };

/** Write a Pi session file under a fresh temp folder: a `session` header (with `cwd` when given), then one assistant entry for each stop. */
export function sessionFileAt(cwd: string | undefined, stops: SessionStop[]): string {
	const header = { type: "session", version: 3, id: "sess-replay", timestamp: "2026-11-29T08:00:00.000Z", ...(cwd === undefined ? {} : { cwd }) };
	let parent: string | null = null;
	const lines = [JSON.stringify(header)];
	for (const stop of stops) {
		lines.push(JSON.stringify({ type: "message", id: stop.id, parentId: parent, timestamp: stop.at, message: { role: "assistant", content: [{ type: "text", text: "Done." }] } }));
		parent = stop.id;
	}
	const file = join(mkdtempSync(join(tmpdir(), "replay-session-")), "session.jsonl");
	writeFileSync(file, `${lines.join("\n")}\n`);
	return file;
}

/**
 * The repo of the replay tests. main: c1 (12-01 10:00, a.txt v1), c2 (12-02 10:00, a.txt v2 and b.txt), c4 (12-03 10:00, a.txt v3).
 * side: c3 (12-02 11:00, side.txt), from c2. The work tree then gets an uncommitted edit of a.txt and an untracked file.
 */
export function replayRepo(): { dir: string; c1: string; c2: string; c3: string; c4: string } {
	const { dir, shas } = scratchRepo([
		{ at: "2026-12-01T10:00:00Z", files: { "a.txt": "v1" } },
		{ at: "2026-12-02T10:00:00Z", files: { "a.txt": "v2", "src/b.txt": "b" } },
		{ at: "2026-12-02T11:00:00Z", files: { "side.txt": "side" }, branch: "side" },
		{ at: "2026-12-03T10:00:00Z", files: { "a.txt": "v3" } },
	]);
	writeFileSync(join(dir, "a.txt"), "uncommitted");
	writeFileSync(join(dir, "untracked.txt"), "untracked");
	const [c1, c2, c3, c4] = shas as [string, string, string, string];
	return { dir, c1, c2, c3, c4 };
}
