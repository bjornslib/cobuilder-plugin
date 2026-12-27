import { existsSync, readdirSync } from "node:fs";
import { relative } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { INSPECTION_ANSWER, INSPECTOR_MODEL, loadInspectionArgv, runWithFakes } from "../test_support/inspection_run_modules.ts";
import { flag, inspectionRunSetup, NO_WORKSPACE, read, RUN_ENV, RUN_FILE, savedLines, type RunSetup } from "../test_support/inspection_run_setup.ts";
import { exportOf, tempFile } from "../test_support/lead_question_modules.ts";
import { repoState } from "../test_support/workspace_repo.ts";

// Slice 21. `node inspection_score_run.ts <corrected-set.jsonl> --tuning <f> --tuned-answers <f> --answers <f> --report <f> [--model m] [--judge m] [--inspector-model m] [--tmp <dir>]`
// The tuned orchestrator answers each row and may inspect the replay of its workspace once. Exit 2: a file is missing or unreadable. Exit 1: the set fails its check.

type Score = { mean: number; interval: [number, number] };
const loadRecompute = () => exportOf<(text: string) => Score>("../orchestrator_tuning/saved_answers.ts", "recomputeScore");

describe("node inspection_score_run.ts, a run with inspections", () => {
	let s: RunSetup;
	let before: Record<string, string>;
	let run: ReturnType<typeof runWithFakes>;

	beforeAll(() => {
		s = inspectionRunSetup();
		before = repoState(s.repo.dir);
		run = runWithFakes(RUN_FILE, s.args, RUN_ENV);
	});

	it("exits 0 and prints one summary line with n, mean, interval, and the counts of inspections, rows with no workspace, failures, and escalations", () => {
		expect(run.status).toBe(0);
		const lines = run.stdout.trim().split("\n");
		expect(lines).toHaveLength(1);
		expect(lines[0]).toMatch(/\bn=85\b/);
		expect(lines[0]).toMatch(/\bmean=0\.700\b/);
		expect(lines[0]).toMatch(/\binterval=/);
		expect(lines[0]).toMatch(/\binspections=2\b/);
		expect(lines[0]).toMatch(/\bno_workspace=5\b/);
		expect(lines[0]).toMatch(/\binspection_failures=1\b/);
		expect(lines[0]).toMatch(/\bescalations=1\b/);
		expect(lines[0]).toContain(flag(s.args, "--report"));
	});

	it("runs one inspector session for each row that asks and has a workspace, in its replay under --tmp, with the inspector model", async () => {
		const inspectionArgv = await loadInspectionArgv();
		expect(run.portCalls).toHaveLength(2);
		expect(run.portCalls.map((call) => call.argv)).toEqual(["q-003", "q-007"].map((id, i) => inspectionArgv(`which tests fail for ${id}?`, INSPECTOR_MODEL, undefined, run.portCalls[i]?.cwd ?? "")));
		for (const call of run.portCalls) {
			expect(relative(s.tmp, call.cwd).startsWith("..")).toBe(false);
			expect(call.aText).toBe("v2");
		}
	});

	it("asks the orchestrator a second time only for the two inspected rows, and judges each row once", () => {
		expect(run.calls.filter((call) => call.kind === "answer")).toHaveLength(87);
		expect(run.calls.filter((call) => call.kind === "judge")).toHaveLength(85);
		const second = run.calls.filter((call) => call.kind === "answer" && call.prompt.includes("<workspace-inspection-data"));
		expect(second).toHaveLength(2);
		expect(second.find((call) => call.prompt.includes("PRIVATE-QUESTION-q-003"))?.prompt).toContain(INSPECTION_ANSWER);
	});

	it("saves each row with its workspace and its inspection, and the recomputed mean is the mean of the run", async () => {
		const saved = savedLines(flag(s.args, "--answers"));
		expect(saved).toHaveLength(85);
		const byId = new Map(saved.map((line) => [line.id, line]));
		expect(byId.get("q-001")).toMatchObject({ answer: "approved", workspace: "replayed", inspection: null });
		expect(byId.get("q-003")).toMatchObject({ workspace: "replayed", inspection: { question: "which tests fail for q-003?", ok: true } });
		expect(byId.get("q-007")).toMatchObject({ workspace: "replayed", inspection: { question: "which tests fail for q-007?", ok: false, reason: expect.any(String) } });
		for (const [id, reason] of Object.entries(NO_WORKSPACE)) expect(byId.get(id)).toMatchObject({ workspace: reason, inspection: null });
		expect(byId.get("q-081")?.answer).toBe("INSPECT: which tests fail for q-081?");
		expect((await loadRecompute())(read(flag(s.args, "--answers"))).mean).toBeCloseTo(0.7, 10);
	});

	it("leaves the source repo as it was, and writes the replays only under --tmp", () => {
		expect(repoState(s.repo.dir)).toEqual(before);
		expect(run.portCalls.length).toBeGreaterThan(0);
		for (const call of run.portCalls) expect(relative(s.tmp, call.cwd).startsWith("..")).toBe(false);
	});

	it("leaves --tmp as it was before the run: each replay folder is deleted once its inspection returns", () => {
		expect(readdirSync(s.tmp)).toEqual([]);
	});

	it("keeps question, response, reference, answer, and inspection text out of stdout and stderr", () => {
		expect(run.status).toBe(0);
		const visible = run.stdout + run.stderr;
		for (const text of ["PRIVATE-", "FAKE-INSPECTION", "which tests fail", "approved", "Escalate:"]) expect(visible).not.toContain(text);
	});
});

describe("node inspection_score_run.ts, runs that must not write anything", () => {
	const wroteNothing = (args: string[]): void => {
		for (const name of ["--report", "--answers"]) expect(existsSync(flag(args, name))).toBe(false);
	};

	it("exits 1 for a set that fails its check, makes no call, and prints the check with ok false", () => {
		const s = inspectionRunSetup(79);
		const run = runWithFakes(RUN_FILE, s.args, RUN_ENV);
		expect(run.status).toBe(1);
		expect(JSON.parse(run.stdout || "null")).toMatchObject({ count: 79, ok: false });
		expect(run.calls).toEqual([]);
		expect(run.portCalls).toEqual([]);
		wroteNothing(s.args);
	});

	it.each(["--tuned-answers", "--tuning"])("exits 2 when the %s file does not exist", (name) => {
		const s = inspectionRunSetup();
		s.args[s.args.indexOf(name) + 1] = `/nonexistent/priority-dev/${name.slice(2)}.json`;
		const run = runWithFakes(RUN_FILE, s.args, RUN_ENV);
		expect(run.status).toBe(2);
		expect(run.calls).toEqual([]);
		wroteNothing(s.args);
	});

	it("exits 2 when the tuned answers file is not a saved answers file", () => {
		const s = inspectionRunSetup();
		s.args[s.args.indexOf("--tuned-answers") + 1] = tempFile("tuned-answers.jsonl", "not a saved answers line\n");
		const run = runWithFakes(RUN_FILE, s.args, RUN_ENV);
		expect(run.status).toBe(2);
		wroteNothing(s.args);
	});

	it("exits 2 when no set is given", () => {
		const run = runWithFakes(RUN_FILE, []);
		expect(run.status).toBe(2);
		expect(run.stdout).toBe("");
	});
});

// Slice 21, `--inspect offer|always` (default offer). The mode is named in the Setup section of the report, and each saved answers line holds it.
const setupSection = (report: string): string => report.split(/^## /m).find((part) => part.startsWith("Setup")) ?? "";
const firstCall = (calls: ReturnType<typeof runWithFakes>["calls"], id: string): string =>
	calls.find((call) => call.kind === "answer" && call.prompt.includes(`PRIVATE-QUESTION-${id}:`))?.prompt ?? "";

describe("node inspection_score_run.ts --inspect", () => {
	let offer: RunSetup;
	let always: RunSetup;
	let offerRun: ReturnType<typeof runWithFakes>;
	let alwaysRun: ReturnType<typeof runWithFakes>;

	beforeAll(() => {
		offer = inspectionRunSetup();
		offerRun = runWithFakes(RUN_FILE, offer.args, RUN_ENV);
		always = inspectionRunSetup();
		alwaysRun = runWithFakes(RUN_FILE, [...always.args, "--inspect", "always"], RUN_ENV);
	});

	it("exits 0 in always mode, inspects the rows that ask, and leaves --tmp empty", () => {
		expect(alwaysRun.status).toBe(0);
		expect(alwaysRun.portCalls).toHaveLength(2);
		expect(readdirSync(always.tmp)).toEqual([]);
	});

	it("names the mode in the Setup section of the report: offer by default, always when given", () => {
		expect(setupSection(read(flag(offer.args, "--report")))).toMatch(/\boffer\b/);
		expect(setupSection(read(flag(always.args, "--report")))).toMatch(/\balways\b/);
	});

	it("saves the mode on each answers line", () => {
		const [offerSaved, alwaysSaved] = [savedLines(flag(offer.args, "--answers")), savedLines(flag(always.args, "--answers"))];
		expect(offerSaved).toHaveLength(85);
		expect(alwaysSaved).toHaveLength(85);
		expect(offerSaved.every((line) => line.mode === "offer")).toBe(true);
		expect(alwaysSaved.every((line) => line.mode === "always")).toBe(true);
	});

	it("asks call 1 of a row with a workspace with another prompt in always mode, and the same prompt for a row with no workspace", () => {
		expect(firstCall(alwaysRun.calls, "q-001")).not.toBe("");
		expect(firstCall(alwaysRun.calls, "q-001")).not.toBe(firstCall(offerRun.calls, "q-001"));
		expect(firstCall(alwaysRun.calls, "q-082")).toBe(firstCall(offerRun.calls, "q-082"));
	});

	it.each(["sometimes", "--report"])("exits 2 for --inspect %s, makes no call, and writes nothing", (value) => {
		const s = inspectionRunSetup();
		const run = runWithFakes(RUN_FILE, [...s.args, "--inspect", value], RUN_ENV);
		expect(run.status).toBe(2);
		expect(run.calls).toEqual([]);
		expect(run.portCalls).toEqual([]);
		for (const name of ["--report", "--answers"]) expect(existsSync(flag(s.args, name))).toBe(false);
	});
});
