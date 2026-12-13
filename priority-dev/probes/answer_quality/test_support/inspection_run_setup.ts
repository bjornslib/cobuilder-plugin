import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { INSPECTOR_MODEL, TUNING } from "./inspection_run_modules.ts";
import { jsonl, leadQuestion, tempFile, type LeadQuestion } from "./lead_question_modules.ts";
import { judgeReply } from "./scripted_model_client.ts";
import { replayRepo, sessionFileAt } from "./workspace_repo.ts";

export const RUN_FILE = new URL("../workspace_inspection/inspection_score_run.ts", import.meta.url).pathname;
export const RUN_MODEL = "ollama/orchestrator-model";
export const RUN_JUDGE = "ollama/judge-model";

/** The rows with no workspace, and the reason of each. */
export const NO_WORKSPACE: Record<string, string> = { "q-081": "no-repo", "q-082": "no-repo", "q-083": "no-time", "q-084": "no-cwd", "q-085": "no-commit" };

/**
 * The environment of the fakes: q-003 and q-007 ask to inspect and have a workspace, q-081 asks and has none. The inspection of q-007 fails.
 * q-010 escalates, and its reference is an answer, so it is flagged.
 */
export const RUN_ENV = { FAKE_INSPECT_IDS: "q-003,q-007,q-081", FAKE_PI_FAIL_IDS: "q-007", FAKE_ESCALATE_IDS: "q-010" };

export type RunSetup = { args: string[]; rows: LeadQuestion[]; repo: ReturnType<typeof replayRepo>; tmp: string; tunedAnswers: string };

/**
 * 85 rows. q-001..q-080 stop at 2026-12-02 10:30 in the replay repo (after commit c2). q-081 and q-082 name a repo that is gone, q-083 names a leaf
 * that the session does not hold, q-084 has a session with no cwd, and q-085 stops before the first commit.
 * The tuned run saved answers that the judge scored 0.2 and 0.6 in turn.
 */
export function inspectionRunSetup(count = 85): RunSetup {
	const repo = replayRepo();
	const stops = Array.from({ length: 80 }, (_, i) => ({ id: `leaf-${leadQuestion(i + 1).id}`, at: "2026-12-02T10:30:00.000Z" }));
	const inRepo = sessionFileAt(repo.dir, [...stops, { id: "leaf-q-085", at: "2026-11-30T09:00:00.000Z" }]);
	const gone = sessionFileAt("/nonexistent/priority-dev/gone-repo", [{ id: "leaf-q-081", at: "2026-12-02T10:30:00.000Z" }, { id: "leaf-q-082", at: "2026-12-02T10:30:00.000Z" }]);
	const noCwd = sessionFileAt(undefined, [{ id: "leaf-q-084", at: "2026-12-02T10:30:00.000Z" }]);
	const sessionOf: Record<number, string> = { 81: gone, 82: gone, 84: noCwd };
	const rows = Array.from({ length: count }, (_, i) => leadQuestion(i + 1, { sessionFile: sessionOf[i + 1] ?? inRepo }));
	const tunedAnswers = rows.map((row, i) => JSON.stringify({ id: row.id, answer: "approved", judgeReply: judgeReply(i % 2 === 0 ? 0.2 : 0.6, "Tuned run.") })).join("\n") + "\n";
	const set = tempFile("corrected.jsonl", jsonl(rows));
	const folder = dirname(set);
	const tmp = mkdtempSync(join(tmpdir(), "inspection-tmp-"));
	const args = [
		set,
		"--tuning", tempFile("tuning.json", JSON.stringify(TUNING)),
		"--tuned-answers", tempFile("tuned-answers.jsonl", tunedAnswers),
		"--answers", join(folder, "inspection-answers.jsonl"),
		"--report", join(folder, "inspection-report.md"),
		"--model", RUN_MODEL,
		"--judge", RUN_JUDGE,
		"--inspector-model", INSPECTOR_MODEL,
		"--tmp", tmp,
	];
	return { args, rows, repo, tmp, tunedAnswers };
}

export const flag = (args: string[], name: string): string => args[args.indexOf(name) + 1] as string;
export const read = (path: string): string => (existsSync(path) ? readFileSync(path, "utf8") : "");
export const savedLines = (path: string): Record<string, unknown>[] =>
	read(path)
		.split("\n")
		.filter((line) => line !== "")
		.map((line) => JSON.parse(line) as Record<string, unknown>);
