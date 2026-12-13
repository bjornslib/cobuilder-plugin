import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { exportOf } from "../test_support/lead_question_modules.ts";
import { replayRepo, repoState, sessionFileAt } from "../test_support/workspace_repo.ts";

// Slice 21. The replay of a workspace: the files of the newest commit (on any ref) at or before the stop, extracted from `git archive` into a new
// folder under the temp root. Nothing writes under the source repo: no checkout, worktree, reset, or stash.

type Replay = { ok: true; dir: string; commit: string } | { ok: false; reason: string };
const loadStopTime = () => exportOf<(sessionFile: string, leafId: string) => string | null>("../workspace_inspection/workspace_replay.ts", "stopTime");
const loadReplay = () => exportOf<(sessionFile: string, leafId: string, tmpRoot: string) => Replay>("../workspace_inspection/workspace_replay.ts", "replayWorkspace");

const STOPS = [
	{ id: "leaf-c2", at: "2026-12-02T10:30:00.000Z" },
	{ id: "leaf-side", at: "2026-12-02T12:00:00.000Z" },
	{ id: "leaf-exact", at: "2026-12-03T10:00:00.000Z" },
	{ id: "leaf-early", at: "2026-11-30T09:00:00.000Z" },
];

function replayOf(leafId: string) {
	const repo = replayRepo();
	const before = repoState(repo.dir);
	const session = sessionFileAt(repo.dir, STOPS);
	const tmpRoot = mkdtempSync(join(tmpdir(), "replay-root-"));
	return { repo, before, session, tmpRoot, leafId };
}

const replayed = (result: Replay): { dir: string; commit: string } => {
	expect(result).toMatchObject({ ok: true });
	return result.ok ? result : { dir: "", commit: "" };
};

describe("stopTime", () => {
	it("gives the timestamp of the entry whose id is the leaf", async () => {
		const stopTime = await loadStopTime();
		const session = sessionFileAt("/work/app", STOPS);
		expect(stopTime(session, "leaf-side")).toBe("2026-12-02T12:00:00.000Z");
		expect(stopTime(session, "leaf-early")).toBe("2026-11-30T09:00:00.000Z");
	});

	it("gives null for a leaf that the file does not hold, and for a file that does not exist", async () => {
		const stopTime = await loadStopTime();
		expect(stopTime(sessionFileAt("/work/app", STOPS), "leaf-missing")).toBeNull();
		expect(stopTime("/nonexistent/priority-dev/session.jsonl", "leaf-side")).toBeNull();
	});
});

describe("replayWorkspace", () => {
	it("picks the newest commit before the stop, and the replay holds that commit's files and nothing uncommitted", async () => {
		const s = replayOf("leaf-c2");
		const result = replayed((await loadReplay())(s.session, s.leafId, s.tmpRoot));
		expect(result.commit).toBe(s.repo.c2);
		expect(readFileSync(join(result.dir, "a.txt"), "utf8")).toBe("v2");
		expect(readFileSync(join(result.dir, "src/b.txt"), "utf8")).toBe("b");
		expect(existsSync(join(result.dir, "side.txt"))).toBe(false);
		expect(existsSync(join(result.dir, "untracked.txt"))).toBe(false);
	});

	it("looks at every ref, so a newer commit on another branch wins", async () => {
		const s = replayOf("leaf-side");
		const result = replayed((await loadReplay())(s.session, s.leafId, s.tmpRoot));
		expect(result.commit).toBe(s.repo.c3);
		expect(readFileSync(join(result.dir, "side.txt"), "utf8")).toBe("side");
	});

	it("takes a commit made at the stop time itself", async () => {
		const s = replayOf("leaf-exact");
		const result = replayed((await loadReplay())(s.session, s.leafId, s.tmpRoot));
		expect(result.commit).toBe(s.repo.c4);
		expect(readFileSync(join(result.dir, "a.txt"), "utf8")).toBe("v3");
	});

	it("writes the replay into a new folder under the temp root, never under the source repo", async () => {
		const s = replayOf("leaf-c2");
		const result = replayed((await loadReplay())(s.session, s.leafId, s.tmpRoot));
		expect(relative(s.tmpRoot, result.dir).startsWith("..")).toBe(false);
		expect(result.dir).not.toBe(s.tmpRoot);
		expect(relative(s.repo.dir, result.dir).startsWith("..")).toBe(true);
		expect(readdirSync(s.tmpRoot)).toHaveLength(1);
	});

	it("leaves the source repo as it was: HEAD, status, worktrees, stash, and refs", async () => {
		const s = replayOf("leaf-side");
		const replay = await loadReplay();
		replayed(replay(s.session, s.leafId, s.tmpRoot));
		replayed(replay(s.session, "leaf-c2", s.tmpRoot));
		expect(repoState(s.repo.dir)).toEqual(s.before);
		expect(readFileSync(join(s.repo.dir, "a.txt"), "utf8")).toBe("uncommitted");
	});

	it("gives two replays of one stop two folders", async () => {
		const s = replayOf("leaf-c2");
		const replay = await loadReplay();
		const [first, second] = [replayed(replay(s.session, s.leafId, s.tmpRoot)), replayed(replay(s.session, s.leafId, s.tmpRoot))];
		expect(first.dir).not.toBe(second.dir);
	});
});

describe("replayWorkspace with no workspace", () => {
	it.each([
		["no-cwd", () => sessionFileAt(undefined, STOPS), "leaf-c2"],
		["no-repo", () => sessionFileAt("/nonexistent/priority-dev/gone-repo", STOPS), "leaf-c2"],
		["no-time", () => sessionFileAt(replayRepo().dir, STOPS), "leaf-missing"],
		["no-commit", () => sessionFileAt(replayRepo().dir, STOPS), "leaf-early"],
	])("gives the reason %s and writes nothing under the temp root", async (reason, session, leafId) => {
		const tmpRoot = mkdtempSync(join(tmpdir(), "replay-root-"));
		expect((await loadReplay())(session(), leafId, tmpRoot)).toEqual({ ok: false, reason });
		expect(readdirSync(tmpRoot)).toEqual([]);
	});

	it("gives no-cwd for a session file that does not exist", async () => {
		const tmpRoot = mkdtempSync(join(tmpdir(), "replay-root-"));
		expect((await loadReplay())("/nonexistent/priority-dev/session.jsonl", "leaf-c2", tmpRoot)).toEqual({ ok: false, reason: "no-cwd" });
	});
});
