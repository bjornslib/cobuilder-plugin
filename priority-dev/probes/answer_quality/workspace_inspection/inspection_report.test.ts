import { beforeAll, describe, expect, it } from "vitest";
import { INSPECTOR_MODEL, runWithFakes, TUNING } from "../test_support/inspection_run_modules.ts";
import { flag, inspectionRunSetup, NO_WORKSPACE, read, RUN_ENV, RUN_FILE, RUN_JUDGE, RUN_MODEL, type RunSetup } from "../test_support/inspection_run_setup.ts";
import { exportOf } from "../test_support/lead_question_modules.ts";

// Slice 21. inspection-report.md: the setup, the tuned run and the inspection run side by side with n, mean, 95% interval, and the 0.60 verdict,
// the inspection counts, the rows with no workspace, the escalations of each run, and one row for each question. Ids, figures, and paths only.

type Score = { perQuestion: { id: string; score: number }[]; mean: number; interval: [number, number] };
const loadRecompute = () => exportOf<(text: string) => Score>("../orchestrator_tuning/saved_answers.ts", "recomputeScore");
const PROMPT_PATH = "probes/answer_quality/judge-prompt.md";
const three = (value: number): string => value.toFixed(3);
const lines = (text: string): string[] => text.split("\n");
const tableRow = (report: string, id: string): string => lines(report).find((line) => new RegExp(`^\\|\\s*${id}\\s*\\|`).test(line)) ?? "";
/** The verdict line of one run: it names that run and not the other, and says whether the mean reaches the bar. */
const verdictLine = (report: string, own: RegExp, other: RegExp): string => lines(report).find((line) => /reach/i.test(line) && own.test(line) && !other.test(line)) ?? "";

describe("inspection-report.md of a run that reaches 0.60", () => {
	let s: RunSetup;
	let report: string;
	let tuned: Score;

	beforeAll(async () => {
		s = inspectionRunSetup();
		runWithFakes(RUN_FILE, s.args, RUN_ENV);
		report = read(flag(s.args, "--report"));
		tuned = (await loadRecompute())(s.tunedAnswers);
	});

	it("names the orchestrator model, the judge model, the judge prompt, the inspector model, the instructions file, and the answers file", () => {
		for (const text of [RUN_MODEL, RUN_JUDGE, PROMPT_PATH, INSPECTOR_MODEL, flag(s.args, "--tuning"), flag(s.args, "--answers")]) expect(report).toContain(text);
	});

	it("gives n, mean, and the 95% interval of both runs, the tuned run recomputed from its saved answers", () => {
		expect(report).toMatch(/\b85\b/);
		expect(report).toContain(three(tuned.mean));
		expect(report).toContain(three(tuned.interval[0]));
		expect(report).toContain(three(tuned.interval[1]));
		expect(report).toContain("0.700");
	});

	it("says the inspection run reaches 0.60, and names abort gate 2 for the tuned run under the bar", () => {
		const inspection = verdictLine(report, /inspection/i, /tuned/i);
		expect(inspection).toMatch(/reaches 0\.60/i);
		expect(inspection).not.toMatch(/abort gate 2/i);
		const tunedLine = verdictLine(report, /tuned/i, /inspection/i);
		expect(tunedLine).toMatch(/does not reach 0\.60/i);
		expect(tunedLine).toMatch(/abort gate 2/i);
	});

	it("counts the inspections asked and the inspections that failed", () => {
		expect(lines(report).some((line) => /inspection/i.test(line) && /ask/i.test(line) && /\b2\b/.test(line))).toBe(true);
		expect(lines(report).some((line) => /inspection/i.test(line) && /fail/i.test(line) && /\b1\b/.test(line))).toBe(true);
	});

	it("counts the rows with no workspace and names each id with its reason", () => {
		expect(lines(report).some((line) => /workspace/i.test(line) && /\b5\b/.test(line))).toBe(true);
		for (const [id, reason] of Object.entries(NO_WORKSPACE)) expect(lines(report).some((line) => line.includes(id) && line.includes(reason))).toBe(true);
	});

	it("counts the escalations of each run and flags q-010 in the inspection run", () => {
		const escalation = lines(report).filter((line) => /escalat|flag/i.test(line));
		expect(escalation.some((line) => /inspection/i.test(line) && !/tuned/i.test(line) && line.includes("q-010"))).toBe(true);
		expect(escalation.some((line) => /tuned/i.test(line) && !/inspection/i.test(line) && line.includes("q-010"))).toBe(false);
		expect(escalation.some((line) => /inspection/i.test(line) && !/tuned/i.test(line) && /\b1\b/.test(line))).toBe(true);
	});

	it("gives one table row for each question with the tuned score, the inspection score, and whether it inspected", () => {
		const tunedScore = (id: string): string => (tuned.perQuestion.find((row) => row.id === id)?.score ?? -1).toFixed(2);
		for (const id of ["q-001", "q-002", "q-085"]) expect(tableRow(report, id)).toContain(tunedScore(id));
		expect(tableRow(report, "q-003")).toMatch(/\byes\b/i);
		expect(tableRow(report, "q-003")).toContain("0.70");
		expect(tableRow(report, "q-007")).toMatch(/\byes\b/i);
		for (const id of ["q-001", "q-081"]) expect(tableRow(report, id)).toMatch(/\bno\b/i);
		expect(lines(report).filter((line) => /^\|\s*q-\d{3}\s*\|/.test(line))).toHaveLength(85);
	});

	it("holds no question, response, reference, answer, tuning, or inspection text", () => {
		expect(report).toContain("q-001");
		for (const text of ["PRIVATE-", "FAKE-INSPECTION", "which tests fail", "approved", "INSPECT:", "Escalate:", TUNING.instructions]) expect(report).not.toContain(text);
	});
});

describe("inspection-report.md of a run under 0.60", () => {
	it("names abort gate 2 for the inspection run, and still exits 0", () => {
		const s = inspectionRunSetup();
		const run = runWithFakes(RUN_FILE, s.args, { ...RUN_ENV, FAKE_SCORE: "0.3" });
		expect(run.status).toBe(0);
		const inspection = verdictLine(read(flag(s.args, "--report")), /inspection/i, /tuned/i);
		expect(inspection).toMatch(/does not reach 0\.60/i);
		expect(inspection).toMatch(/abort gate 2/i);
	});
});
