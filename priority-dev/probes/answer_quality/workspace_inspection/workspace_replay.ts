// The replay of the workspace of a team lead at one stop: the files of the newest commit, on any ref, at or before the stop.
// Only `git rev-parse`, `git rev-list`, and `git archive` run against the source repo, and none of them writes under it.
// So the replay holds committed files only: an edit that was not committed at the stop is missing.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

export type NoWorkspace = "no-cwd" | "no-repo" | "no-time" | "no-commit" | "archive-failed";
export type WorkspaceCommit = { ok: true; cwd: string; commit: string } | { ok: false; reason: NoWorkspace };
export type Replay = { ok: true; dir: string; commit: string } | { ok: false; reason: NoWorkspace };

/** The parsed JSON lines of a session file, or null when the file cannot be read. A line that is not JSON is skipped. */
function entriesOf(sessionFile: string): Record<string, unknown>[] | null {
	if (!existsSync(sessionFile)) return null;
	const entries: Record<string, unknown>[] = [];
	for (const line of readFileSync(sessionFile, "utf8").split("\n")) {
		try {
			const value: unknown = JSON.parse(line);
			if (typeof value === "object" && value !== null && !Array.isArray(value)) entries.push(value as Record<string, unknown>);
		} catch {
			// A blank or broken line holds no entry.
		}
	}
	return entries;
}

/** The timestamp of the session entry whose id is the leaf, or null. */
export function stopTime(sessionFile: string, leafId: string): string | null {
	const entry = entriesOf(sessionFile)?.find((value) => value.id === leafId);
	return typeof entry?.timestamp === "string" ? entry.timestamp : null;
}

/** The newest commit, on any ref, at or before `seconds`: its sha, "" when there is none, or null when `cwd` is not a Git repo. */
function newestCommit(cwd: string, seconds: number): string | null {
	const found = spawnSync("git", ["-C", cwd, "rev-list", "-1", `--before=@${seconds}`, "--all"], { encoding: "utf8" });
	return found.status === 0 ? found.stdout.trim() : null;
}

/**
 * The folder of the session and the newest commit, on any ref, at or before the stop. `lookups` keeps the answer of Git for each folder and
 * stop second, so that many stops at one time in one repo ask Git once.
 */
export function workspaceCommit(sessionFile: string, leafId: string, lookups = new Map<string, string | null>()): WorkspaceCommit {
	const header = entriesOf(sessionFile)?.[0];
	const cwd = header?.type === "session" ? header.cwd : undefined;
	if (typeof cwd !== "string" || cwd === "") return { ok: false, reason: "no-cwd" };
	if (!existsSync(cwd)) return { ok: false, reason: "no-repo" };
	const time = stopTime(sessionFile, leafId);
	const ms = time === null ? Number.NaN : Date.parse(time);
	if (Number.isNaN(ms)) return { ok: false, reason: "no-time" };
	const seconds = Math.floor(ms / 1000);
	const key = `${cwd}\n${seconds}`;
	if (!lookups.has(key)) lookups.set(key, newestCommit(cwd, seconds));
	const commit = lookups.get(key) ?? null;
	if (commit === null) return { ok: false, reason: "no-repo" };
	return commit === "" ? { ok: false, reason: "no-commit" } : { ok: true, cwd, commit };
}

/** Extract the files of the commit into a new folder under `tmpRoot`. The folder is removed again when the archive fails. */
export function archiveInto(at: { cwd: string; commit: string }, tmpRoot: string): Replay {
	const dir = mkdtempSync(join(tmpRoot, "replay-"));
	const piped = spawnSync("bash", ["-o", "pipefail", "-c", 'git -C "$1" archive --format=tar "$2" | tar -x -C "$3"', "bash", at.cwd, at.commit, dir], { encoding: "utf8" });
	if (piped.status === 0) return { ok: true, dir, commit: at.commit };
	rmSync(dir, { recursive: true, force: true });
	return { ok: false, reason: "archive-failed" };
}

/** The replay of the workspace at the stop, or the reason that there is none. */
export function replayWorkspace(sessionFile: string, leafId: string, tmpRoot: string): Replay {
	const at = workspaceCommit(sessionFile, leafId);
	return at.ok ? archiveInto(at, tmpRoot) : at;
}
