import { describe, expect, it } from "vitest";
import { exportOf, leadQuestions, loadCheckQuestionSet, type LeadQuestion } from "../test_support/lead_question_modules.ts";

// Slice 20. The engineer's feedback rows, as the review page writes them: { id, verdict, rightAnswer, note }.
type Verdict = "label_right" | "label_wrong" | "drop" | "answer_acceptable" | null;
type FeedbackRow = { id: string; verdict: Verdict | string; rightAnswer: string; note: string; [extra: string]: unknown };
type Confirmation = { confirmedBy: string; confirmedOn: string };
type LabelFeedbackCounts = { label_right: number; label_wrong: number; drop: number; answer_acceptable: number; no_feedback: number };
type ApplyLabelFeedback = (rows: LeadQuestion[], feedback: FeedbackRow[], confirmation: Confirmation) => { rows: LeadQuestion[]; counts: LabelFeedbackCounts };

const load = () => exportOf<ApplyLabelFeedback>("../orchestrator_tuning/label_feedback.ts", "applyLabelFeedback");

const ENGINEER: Confirmation = { confirmedBy: "engineer-login", confirmedOn: "2026-12-14" };
const feedback = (id: string, verdict: Verdict | string, rightAnswer = "", note = "", extra: Record<string, unknown> = {}): FeedbackRow => ({ id, verdict, rightAnswer, note, ...extra });

async function apply(rows: LeadQuestion[], rowsOfFeedback: FeedbackRow[]) {
	return (await load())(rows, rowsOfFeedback, ENGINEER);
}

describe("applyLabelFeedback, one verdict at a time", () => {
	it("label_right keeps the reference and sets the confirmation to the engineer", async () => {
		const rows = leadQuestions(3);
		const result = await apply(rows, [feedback("q-002", "label_right")]);
		expect(result.rows[1]).toEqual({ ...rows[1], confirmedBy: "engineer-login", confirmedOn: "2026-12-14" });
		expect(result.rows[1].reference).toBe(rows[1].reference);
	});

	it("label_wrong replaces the reference with rightAnswer and sets the confirmation to the engineer", async () => {
		const rows = leadQuestions(3);
		const result = await apply(rows, [feedback("q-002", "label_wrong", "PRIVATE-CORRECTED-q-002: keep the budget he chose.")]);
		expect(result.rows[1]).toEqual({ ...rows[1], reference: "PRIVATE-CORRECTED-q-002: keep the budget he chose.", confirmedBy: "engineer-login", confirmedOn: "2026-12-14" });
	});

	it("drop removes the row and keeps the order of the others", async () => {
		const rows = leadQuestions(4);
		const result = await apply(rows, [feedback("q-002", "drop")]);
		expect(result.rows.map((row) => row.id)).toEqual(["q-001", "q-003", "q-004"]);
		expect(result.rows[0]).toEqual(rows[0]);
	});

	it("answer_acceptable keeps the row exactly as it is, label and confirmation included", async () => {
		const rows = leadQuestions(3);
		const result = await apply(rows, [feedback("q-003", "answer_acceptable", "", "The model answer is fine too.")]);
		expect(result.rows).toEqual(rows);
	});

	it("leaves a row with no feedback exactly as it is", async () => {
		const rows = leadQuestions(3);
		const result = await apply(rows, [feedback("q-001", "label_right")]);
		expect(result.rows[1]).toEqual(rows[1]);
		expect(result.rows[2]).toEqual(rows[2]);
	});

	it("treats a verdict of null with a note as a comment: the row stays as it is", async () => {
		const rows = leadQuestions(2);
		const result = await apply(rows, [feedback("q-001", null, "", "Check this with the lead first.")]);
		expect(result.rows).toEqual(rows);
	});

	it("ignores rightAnswer and note unless the verdict is label_wrong", async () => {
		const rows = leadQuestions(3);
		const result = await apply(rows, [feedback("q-001", "label_right", "PRIVATE-STRAY-ANSWER", "a note"), feedback("q-002", "answer_acceptable", "PRIVATE-STRAY-ANSWER")]);
		expect(result.rows[0].reference).toBe(rows[0].reference);
		expect(result.rows[1].reference).toBe(rows[1].reference);
	});

	it("tolerates extra fields on a feedback row", async () => {
		const rows = leadQuestions(2);
		const result = await apply(rows, [feedback("q-001", "label_wrong", "PRIVATE-CORRECTED-q-001", "n", { reviewedAt: "2026-12-14T09:00:00Z", extra: { deep: [1, 2] } })]);
		expect(result.rows[0].reference).toBe("PRIVATE-CORRECTED-q-001");
	});

	it("does not depend on the order of the feedback rows", async () => {
		const rows = leadQuestions(4);
		const forward = await apply(rows, [feedback("q-001", "label_right"), feedback("q-003", "drop")]);
		const backward = await apply(rows, [feedback("q-003", "drop"), feedback("q-001", "label_right")]);
		expect(backward).toEqual(forward);
	});

	it("never changes the rows or the feedback that it is given", async () => {
		const rows = leadQuestions(3);
		const before = JSON.stringify(rows);
		const rowsOfFeedback = [feedback("q-001", "label_wrong", "PRIVATE-CORRECTED-q-001"), feedback("q-002", "drop")];
		const feedbackBefore = JSON.stringify(rowsOfFeedback);
		await apply(rows, rowsOfFeedback);
		expect(JSON.stringify(rows)).toBe(before);
		expect(JSON.stringify(rowsOfFeedback)).toBe(feedbackBefore);
	});
});

describe("applyLabelFeedback, the counts", () => {
	it("counts each verdict once, and the rows with no verdict as no_feedback", async () => {
		const rows = leadQuestions(10);
		const result = await apply(rows, [
			feedback("q-001", "label_right"),
			feedback("q-002", "label_right"),
			feedback("q-003", "label_right"),
			feedback("q-004", "label_wrong", "PRIVATE-CORRECTED-q-004"),
			feedback("q-005", "label_wrong", "PRIVATE-CORRECTED-q-005"),
			feedback("q-006", "drop"),
			feedback("q-007", "answer_acceptable"),
			feedback("q-008", "answer_acceptable"),
			feedback("q-009", null, "", "only a comment"),
		]);
		expect(result.counts).toEqual({ label_right: 3, label_wrong: 2, drop: 1, answer_acceptable: 2, no_feedback: 2 });
		expect(result.rows).toHaveLength(9);
	});

	it("gives all zeros, and every row as no_feedback, for no feedback at all", async () => {
		const rows = leadQuestions(5);
		const result = await apply(rows, []);
		expect(result.counts).toEqual({ label_right: 0, label_wrong: 0, drop: 0, answer_acceptable: 0, no_feedback: 5 });
		expect(result.rows).toEqual(rows);
	});

	it("has counts that add up to the number of rows of the original set", async () => {
		const rows = leadQuestions(12);
		const result = await apply(rows, [feedback("q-001", "drop"), feedback("q-002", "drop"), feedback("q-003", "label_wrong", "PRIVATE-CORRECTED-q-003"), feedback("q-004", "label_right")]);
		const { label_right, label_wrong, drop, answer_acceptable, no_feedback } = result.counts;
		expect(label_right + label_wrong + drop + answer_acceptable + no_feedback).toBe(rows.length);
		expect(result.rows).toHaveLength(rows.length - drop);
	});

	it("gives a set that still passes the question-set check when the drops leave 80 rows or more", async () => {
		const rows = leadQuestions(90);
		const dropped = Array.from({ length: 10 }, (_, index) => feedback(`q-${String(index + 1).padStart(3, "0")}`, "drop"));
		const result = await apply(rows, [...dropped, feedback("q-011", "label_wrong", "PRIVATE-CORRECTED-q-011")]);
		const check = (await loadCheckQuestionSet())(result.rows);
		expect(check).toMatchObject({ count: 80, ok: true });
	});
});

describe("applyLabelFeedback, a feedback file that cannot be applied", () => {
	const mustThrow = async (rows: LeadQuestion[], rowsOfFeedback: FeedbackRow[]): Promise<Error> => {
		const applyFeedback = await load();
		let caught: unknown = null;
		try {
			applyFeedback(rows, rowsOfFeedback, ENGINEER);
		} catch (error) {
			caught = error;
		}
		expect(caught).toBeInstanceOf(Error);
		return caught as Error;
	};

	it("throws for label_wrong with an empty rightAnswer", async () => {
		await mustThrow(leadQuestions(2), [feedback("q-001", "label_wrong", "")]);
	});

	it("throws for label_wrong with a blank rightAnswer", async () => {
		await mustThrow(leadQuestions(2), [feedback("q-001", "label_wrong", "  \n ")]);
	});

	it("throws for a verdict that is not one of the four", async () => {
		await mustThrow(leadQuestions(2), [feedback("q-001", "maybe")]);
	});

	it("throws for a feedback id that no row of the set has", async () => {
		await mustThrow(leadQuestions(2), [feedback("q-099", "label_right")]);
	});

	it("throws for two feedback rows with the same id", async () => {
		await mustThrow(leadQuestions(2), [feedback("q-001", "label_right"), feedback("q-001", "drop")]);
	});

	it("keeps row text out of the error message", async () => {
		const rows = leadQuestions(2);
		const error = await mustThrow(rows, [feedback("q-001", "label_wrong", "")]);
		expect(error.message).not.toContain("PRIVATE-");
	});
});
