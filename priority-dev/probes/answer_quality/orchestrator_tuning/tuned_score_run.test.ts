import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { runWithFakeClient } from "../test_support/fake_client_module.ts";
import { exportOf, jsonl, leadQuestion, leadQuestions, tempFile, type LeadQuestion } from "../test_support/lead_question_modules.ts";
import { judgeReply } from "../test_support/scripted_model_client.ts";

// Slice 20. `node tuned_score_run.ts <questions.jsonl> --feedback <f> --tuning <f> --first-answers <f> --answers <f> --corrected-set <f> --report <f> --engineer <login> --date <YYYY-MM-DD> [--model <m>] [--judge <m>]`
// Exit 0: the corrected set, the answers file, and the report are written. Exit 1: the corrected set fails its check, or tuning material leaks; stdout says why, nothing is written. Exit 2: a file is missing or unreadable.
const RUN_FILE = new URL("./tuned_score_run.ts", import.meta.url).pathname;
type Score = { mean: number };
const loadRecompute = () => exportOf<(text: string) => Score>("../orchestrator_tuning/saved_answers.ts", "recomputeScore");

const TEXT = "Build on the design branch, keep the release train frozen until Friday, and ask the reviewer before any merge to master happens.";
const id = (n: number): string => `q-${String(n).padStart(3, "0")}`;

type Feedback = { id: string; verdict: string | null; rightAnswer: string; note: string; [extra: string]: unknown };
const feedbackRow = (n: number, verdict: string | null, rightAnswer = "", note = ""): Feedback => ({ id: id(n), verdict, rightAnswer, note, reviewedAt: "2026-12-14" });

/** q-001..010 right, q-011..012 wrong, q-013..015 dropped, q-016..019 acceptable. */
const feedbackRows = (): Feedback[] => [
	...Array.from({ length: 10 }, (_, i) => feedbackRow(i + 1, "label_right")),
	feedbackRow(11, "label_wrong", `PRIVATE-CORRECTED-q-011: ${TEXT}`),
	feedbackRow(12, "label_wrong", "PRIVATE-CORRECTED-q-012: keep the budget."),
	...[13, 14, 15].map((n) => feedbackRow(n, "drop")),
	...[16, 17, 18, 19].map((n) => feedbackRow(n, "answer_acceptable", "", "The answer is fine.")),
	feedbackRow(20, null, "", "Only a comment."),
];

const example = (n: number, over: Record<string, string> = {}) => ({
	sessionFile: `/sessions/outside/EXAMPLE-SESSION-${n}.jsonl`,
	question: `EXAMPLE-QUESTION-${n}: should the child open the pull request?`,
	lastResponse: `EXAMPLE-RESPONSE-${n}: the child stopped. Should it open the pull request?`,
	reply: `EXAMPLE-REPLY-${n}: keep the budget I chose.`,
	...over,
});
const TUNING = { instructions: "TUNING-INSTRUCTIONS: keep the choice the engineer already made.", examples: [example(1), example(2)] };

type Setup = { args: string[]; rows: LeadQuestion[] };

function setup(over: { rows?: LeadQuestion[]; feedback?: Feedback[]; tuning?: unknown; firstScore?: number; firstAnswers?: Record<string, string>; firstNotes?: Record<string, string> } = {}): Setup {
	const rows = over.rows ?? leadQuestions(90);
	const first = rows.map((row) => JSON.stringify({ id: row.id, answer: over.firstAnswers?.[row.id] ?? "approved", judgeReply: judgeReply(over.firstScore ?? 0.4, over.firstNotes?.[row.id] ?? "First run.") })).join("\n") + "\n";
	const q = tempFile("team_lead_questions.jsonl", jsonl(rows));
	const dir = dirname(q);
	const args = [
		q,
		"--feedback", tempFile("feedback.json", JSON.stringify(over.feedback ?? feedbackRows())),
		"--tuning", tempFile("tuning.json", JSON.stringify(over.tuning ?? TUNING)),
		"--first-answers", tempFile("first-answers.jsonl", first),
		"--answers", join(dir, "tuned-answers.jsonl"),
		"--corrected-set", join(dir, "corrected.jsonl"),
		"--report", join(dir, "score-report.md"),
		"--engineer", "engineer-login",
		"--date", "2026-12-14",
	];
	return { args, rows };
}

const flag = (args: string[], name: string): string => args[args.indexOf(name) + 1];
const read = (path: string): string => (existsSync(path) ? readFileSync(path, "utf8") : "");
const lines = (text: string): string[] => text.split("\n");

describe("node tuned_score_run.ts, the second run on the corrected labels", () => {
	it("writes the corrected set: drops removed, wrong labels replaced, confirmations set, the rest unchanged", () => {
		const { args, rows } = setup();
		const run = runWithFakeClient(RUN_FILE, args);
		expect(run.status).toBe(0);
		const corrected = lines(read(flag(args, "--corrected-set"))).filter((line) => line !== "").map((line) => JSON.parse(line) as LeadQuestion);
		expect(corrected).toHaveLength(87);
		expect(corrected.map((row) => row.id)).not.toContain("q-013");
		expect(corrected.find((row) => row.id === "q-011")).toMatchObject({ reference: `PRIVATE-CORRECTED-q-011: ${TEXT}`, confirmedBy: "engineer-login", confirmedOn: "2026-12-14" });
		expect(corrected.find((row) => row.id === "q-001")).toMatchObject({ reference: rows[0].reference, confirmedBy: "engineer-login", confirmedOn: "2026-12-14" });
		expect(corrected.find((row) => row.id === "q-016")).toEqual(rows[15]);
		expect(corrected.find((row) => row.id === "q-020")).toEqual(rows[19]);
	});

	it("shows the orchestrator model the tuning, and the judge the corrected reference and no tuning", () => {
		const { args } = setup();
		const run = runWithFakeClient(RUN_FILE, args);
		expect(run.status).toBe(0);
		const answers = run.calls.filter((call) => call.kind === "answer");
		const judged = run.calls.filter((call) => call.kind === "judge");
		expect(answers).toHaveLength(87);
		expect(judged).toHaveLength(87);
		for (const call of answers) {
			expect(call.prompt).toContain(TUNING.instructions);
			expect(call.prompt).toContain(TUNING.examples[1].reply);
			expect(call.prompt).not.toContain("PRIVATE-REFERENCE-");
			expect(call.prompt).not.toContain("PRIVATE-CORRECTED-");
		}
		const wrong = judged.find((call) => call.prompt.includes("PRIVATE-QUESTION-q-012") || call.prompt.includes("PRIVATE-RESPONSE-q-012"));
		expect(wrong?.prompt).toContain("PRIVATE-CORRECTED-q-012: keep the budget.");
		expect(wrong?.prompt).not.toContain("PRIVATE-REFERENCE-q-012");
		for (const call of judged) expect(call.prompt).not.toContain(TUNING.instructions);
	});

	it("saves the answers of the tuned run, and the recomputed mean is the mean in the report", async () => {
		const { args } = setup();
		const run = runWithFakeClient(RUN_FILE, args);
		expect(run.status).toBe(0);
		const again = (await loadRecompute())(read(flag(args, "--answers")));
		expect(again.mean).toBeCloseTo(0.7, 10);
		const report = read(flag(args, "--report"));
		expect(lines(report).some((line) => /mean/i.test(line) && line.includes("0.400") && line.includes("0.700"))).toBe(true);
		expect(run.stdout).toContain(`mean=${again.mean.toFixed(3)}`);
	});

	it("writes both runs into the report: the first run recomputed from its saved answers, n for each, and the label feedback", () => {
		const { args } = setup();
		const run = runWithFakeClient(RUN_FILE, args, { FAKE_SCORE: "0.7" });
		expect(run.status).toBe(0);
		const report = read(flag(args, "--report"));
		expect(report).toMatch(/first run/i);
		expect(report).toMatch(/tuned run/i);
		expect(lines(report).some((line) => /\bn\b/i.test(line) && line.includes("90") && line.includes("87"))).toBe(true);
		expect(lines(report).some((line) => /right/i.test(line) && /\b10\b/.test(line))).toBe(true);
		expect(lines(report).some((line) => /wrong/i.test(line) && /\b2\b/.test(line))).toBe(true);
		expect(lines(report).some((line) => /drop/i.test(line) && /\b3\b/.test(line))).toBe(true);
		expect(lines(report).some((line) => /acceptable/i.test(line) && /\b4\b/.test(line))).toBe(true);
		expect(lines(report).some((line) => /example/i.test(line) && /\b2\b/.test(line))).toBe(true);
		expect(report).toContain(flag(args, "--answers"));
	});

	it("says the tuned run reaches 0.60 for a judge that scores 0.7", () => {
		const { args } = setup();
		const run = runWithFakeClient(RUN_FILE, args, { FAKE_SCORE: "0.7" });
		expect(run.status).toBe(0);
		const bar = lines(read(flag(args, "--report"))).find((line) => /tuned run/i.test(line) && /reach/i.test(line)) ?? "";
		expect(bar).toMatch(/reaches 0\.60/i);
		expect(bar).not.toMatch(/abort gate 2/i);
	});

	it("names abort gate 2 for a judge that scores 0.3, and still exits 0", () => {
		const { args } = setup();
		const run = runWithFakeClient(RUN_FILE, args, { FAKE_SCORE: "0.3" });
		expect(run.status).toBe(0);
		const bar = lines(read(flag(args, "--report"))).find((line) => /tuned run/i.test(line) && /reach/i.test(line)) ?? "";
		expect(bar).toMatch(/does not reach 0\.60/i);
		expect(bar).toMatch(/abort gate 2/i);
	});

	it("keeps question, response, reference, and answer text out of stdout, stderr, and the report", () => {
		const { args } = setup();
		const run = runWithFakeClient(RUN_FILE, args);
		expect(run.status).toBe(0);
		const visible = run.stdout + run.stderr + read(flag(args, "--report"));
		expect(visible).not.toContain("PRIVATE-");
		expect(visible).not.toContain("EXAMPLE-");
		expect(visible).not.toContain("approved");
	});
});

describe("node tuned_score_run.ts, runs that must not write anything", () => {
	const wroteNothing = (args: string[]): void => {
		for (const name of ["--report", "--answers", "--corrected-set"]) expect(existsSync(flag(args, name))).toBe(false);
	};

	it("exits 1 when the drops leave fewer than 80 rows, and prints the check with ok false", () => {
		const drops = Array.from({ length: 11 }, (_, i) => feedbackRow(i + 1, "drop"));
		const { args } = setup({ feedback: drops });
		const run = runWithFakeClient(RUN_FILE, args);
		expect(run.status).toBe(1);
		expect(JSON.parse(run.stdout || "null")).toMatchObject({ count: 79, ok: false });
		expect(run.stdout + run.stderr).not.toContain("PRIVATE-");
		expect(run.calls).toHaveLength(0);
		wroteNothing(args);
	});

	it("exits 1 when a tuning example comes from a session of the set, and names the example by its index", () => {
		const rows = leadQuestions(90);
		const { args } = setup({ rows, tuning: { ...TUNING, examples: [example(1), example(2, { sessionFile: rows[40].sessionFile })] } });
		const run = runWithFakeClient(RUN_FILE, args);
		expect(run.status).toBe(1);
		expect(JSON.parse(run.stdout || "null")).toMatchObject({ ok: false, leakingExamples: [1] });
		expect(run.calls).toHaveLength(0);
		wroteNothing(args);
	});

	it("exits 1 when the reply of a tuning example shares 60 characters with a reference of the set", () => {
		const rows = leadQuestions(90);
		rows[30] = leadQuestion(31, { reference: TEXT });
		const { args } = setup({ rows, tuning: { ...TUNING, examples: [example(1, { reply: `Yes. ${TEXT.slice(0, 70)}` }), example(2)] } });
		const run = runWithFakeClient(RUN_FILE, args);
		expect(run.status).toBe(1);
		expect(JSON.parse(run.stdout || "null")).toMatchObject({ ok: false, leakingExamples: [0] });
		wroteNothing(args);
	});

	it("exits 1 when the reply of a tuning example shares 60 characters with a corrected reference", () => {
		const { args } = setup({ tuning: { ...TUNING, examples: [example(1), example(2, { reply: `Yes. ${TEXT.slice(0, 70)}` })] } });
		const run = runWithFakeClient(RUN_FILE, args);
		expect(run.status).toBe(1);
		expect(JSON.parse(run.stdout || "null")).toMatchObject({ ok: false, leakingExamples: [1] });
		wroteNothing(args);
	});

	it("exits 1 for a feedback file that cannot be applied, without a copy of the row text", () => {
		const { args } = setup({ feedback: [feedbackRow(1, "label_wrong", "")] });
		const run = runWithFakeClient(RUN_FILE, args);
		expect(run.status).toBe(1);
		expect(JSON.parse(run.stdout || "null")).toMatchObject({ ok: false });
		expect(run.stdout + run.stderr).not.toContain("PRIVATE-");
		wroteNothing(args);
	});

	it("exits 2 when the feedback file does not exist", () => {
		const { args } = setup();
		args[args.indexOf("--feedback") + 1] = "/nonexistent/priority-dev/feedback.json";
		const run = runWithFakeClient(RUN_FILE, args);
		expect(run.status).toBe(2);
		wroteNothing(args);
	});

	it("exits 2 when no question file is given", () => {
		const run = runWithFakeClient(RUN_FILE, []);
		expect(run.status).toBe(2);
		expect(run.stdout).toBe("");
	});

	it("exits 2 when the first-answers file does not exist", () => {
		const { args } = setup();
		args[args.indexOf("--first-answers") + 1] = "/nonexistent/priority-dev/first-answers.jsonl";
		const run = runWithFakeClient(RUN_FILE, args);
		expect(run.status).toBe(2);
		wroteNothing(args);
	});
});

describe("node tuned_score_run.ts, the escalations of each run against the corrected labels", () => {
	const ESCALATE = "Escalate: the engineer must decide this.";
	/**
	 * q-011 holds an escalation as its reference, and the engineer corrected it to an answer. q-012 holds an answer, and he corrected it to an escalation.
	 * The first run escalates on q-007, q-011, q-012, and q-013 (a dropped row). The tuned run escalates on q-005 and q-012.
	 */
	function escalationSetup(): Setup {
		const rows = leadQuestions(90);
		rows[10] = leadQuestion(11, { reference: "Escalate: the engineer chooses the branch." });
		const feedback = feedbackRows().map((row) => (row.id === "q-012" ? { ...row, rightAnswer: "Escalate: ask the engineer about the budget." } : row));
		const firstAnswers = Object.fromEntries(["q-007", "q-011", "q-012", "q-013"].map((key) => [key, ESCALATE]));
		return setup({ rows, feedback, firstAnswers });
	}
	const ENV = { FAKE_ESCALATE_IDS: "q-005,q-012" };
	/** The lines about escalations that name one run and not the other. */
	const runLines = (report: string, own: RegExp, other: RegExp): string => lines(report).filter((line) => /escalat|flag/i.test(line) && own.test(line) && !other.test(line)).join("\n");

	it("adds the escalation count and the flagged count of the tuned run to the stdout summary", () => {
		const { args } = escalationSetup();
		const run = runWithFakeClient(RUN_FILE, args, ENV);
		expect(run.status).toBe(0);
		expect(run.stdout).toMatch(/\bescalations=2\b/);
		expect(run.stdout).toMatch(/\bflagged=1\b/);
	});

	it("flags in the report the tuned escalation on a row whose corrected reference is an answer, and not the one whose corrected reference is an escalation", () => {
		const { args } = escalationSetup();
		const run = runWithFakeClient(RUN_FILE, args, ENV);
		expect(run.status).toBe(0);
		const report = read(flag(args, "--report"));
		expect(lines(report).some((line) => /escalat/i.test(line) && /tuned run/i.test(line) && /\b2\b/.test(line))).toBe(true);
		const tuned = runLines(report, /tuned run/i, /first run/i);
		expect(tuned).toContain("q-005");
		expect(tuned).not.toContain("q-012");
	});

	it("flags the first run's escalations against the corrected labels: q-007 and q-011, and not q-012 or the dropped q-013", () => {
		const { args } = escalationSetup();
		const run = runWithFakeClient(RUN_FILE, args, ENV);
		expect(run.status).toBe(0);
		const report = read(flag(args, "--report"));
		expect(lines(report).some((line) => /escalat/i.test(line) && /first run/i.test(line) && /\b4\b/.test(line))).toBe(true);
		const first = runLines(report, /first run/i, /tuned run/i);
		expect(first).toContain("q-007");
		expect(first).toContain("q-011");
		expect(first).not.toContain("q-012");
		expect(first).not.toContain("q-013");
	});

	it("keeps the escalation text of the answers out of stdout, stderr, and the report", () => {
		const { args } = escalationSetup();
		const run = runWithFakeClient(RUN_FILE, args, ENV);
		expect(run.status).toBe(0);
		expect(run.stdout + run.stderr + read(flag(args, "--report"))).not.toContain("must decide this");
	});
});

describe("node tuned_score_run.ts, judge notes that quote their row", () => {
	const quoted = (length: number): string => TEXT.slice(5, 5 + length);

	it("holds back a first run note that quotes 70 characters of the row's corrected reference, and keeps the row and a note that quotes less than 60", () => {
		const short = `Close, but the answer drops "${quoted(40)}".`;
		const { args } = setup({ firstNotes: { "q-011": `The answer misses "${quoted(70)}".`, "q-001": short } });
		const run = runWithFakeClient(RUN_FILE, args);
		expect(run.status).toBe(0);
		const report = read(flag(args, "--report"));
		expect(report).not.toContain(quoted(70));
		expect(lines(report).find((line) => line.startsWith("| q-011 |")) ?? "").toContain("0.40");
		expect(report).toContain(short);
	});
});

describe("node tuned_score_run.ts --from-saved, the report again from the saved answers with no model call", () => {
	/** A client module that records any call in FAKE_CALLS_FILE, then throws. */
	const THROWING_CLIENT = `
import { appendFileSync } from "node:fs";
export function modelClient() {
	return {
		async complete(model, prompt) {
			if (process.env.FAKE_CALLS_FILE) appendFileSync(process.env.FAKE_CALLS_FILE, JSON.stringify({ kind: "answer", model, prompt }) + "\\n");
			throw new Error("no model call is allowed");
		},
	};
}
`;
	const offline = (): Record<string, string> => ({ ANSWER_QUALITY_CLIENT_MODULE: tempFile("throwing_client.mjs", THROWING_CLIENT) });
	const QUESTION = "Should the child agent open the pull request now, or wait until the reviewer has approved the change to the release branch?";

	/** The saved answers of a tuned run on the corrected set: q-013..015 are dropped. q-004's note quotes 70 characters of its question. */
	function savedSetup(): Setup & { saved: string } {
		const rows = leadQuestions(90);
		rows[3] = leadQuestion(4, { question: QUESTION });
		const base = setup({ rows });
		const kept = rows.filter((row) => !["q-013", "q-014", "q-015"].includes(row.id));
		const note = (id: string): string => (id === "q-004" ? `The answer skips "${QUESTION.slice(3, 73)}".` : "Tuned run.");
		const saved = kept.map((row) => JSON.stringify({ id: row.id, answer: "approved", judgeReply: judgeReply(0.7, note(row.id)) })).join("\n") + "\n";
		writeFileSync(flag(base.args, "--answers"), saved);
		return { ...base, saved };
	}

	it("exits 0, writes the report, and makes no model call", () => {
		const { args } = savedSetup();
		const run = runWithFakeClient(RUN_FILE, [...args, "--from-saved"], offline());
		expect(run.status).toBe(0);
		expect(run.calls).toHaveLength(0);
		expect(existsSync(flag(args, "--report"))).toBe(true);
	});

	it("gives both means from the saved answers files, and leaves the tuned answers file as it was", () => {
		const { args, saved } = savedSetup();
		const run = runWithFakeClient(RUN_FILE, [...args, "--from-saved"], offline());
		expect(run.status).toBe(0);
		const report = read(flag(args, "--report"));
		expect(lines(report).some((line) => /mean/i.test(line) && line.includes("0.400") && line.includes("0.700"))).toBe(true);
		expect(lines(report).some((line) => /\bn\b/i.test(line) && line.includes("90") && line.includes("87"))).toBe(true);
		expect(read(flag(args, "--answers"))).toBe(saved);
	});

	it("holds back a saved tuned note that quotes its row, and keeps private text out of the report", () => {
		const { args } = savedSetup();
		const run = runWithFakeClient(RUN_FILE, [...args, "--from-saved"], offline());
		expect(run.status).toBe(0);
		const report = read(flag(args, "--report"));
		expect(report).not.toContain(QUESTION.slice(3, 73));
		expect(lines(report).find((line) => line.startsWith("| q-004 |")) ?? "").toContain("0.70");
		expect(run.stdout + run.stderr + report).not.toContain("PRIVATE-");
	});

	it("exits 2 and writes no report when the saved tuned answers file does not exist", () => {
		const { args } = setup();
		const run = runWithFakeClient(RUN_FILE, [...args, "--from-saved"], offline());
		expect(run.status).toBe(2);
		expect(run.calls).toHaveLength(0);
		expect(existsSync(flag(args, "--report"))).toBe(false);
	});
});
