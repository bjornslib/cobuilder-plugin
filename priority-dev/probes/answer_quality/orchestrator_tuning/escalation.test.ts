import { describe, expect, it } from "vitest";
import { exportOf, leadQuestion, leadQuestions, type LeadQuestion } from "../test_support/lead_question_modules.ts";
import { judgeReply } from "../test_support/scripted_model_client.ts";

// Slice 20. An answer that escalates to the engineer, and the escalations of one run against the corrected labels.
type EscalationCount = { escalated: string[]; flagged: string[] };
type IsEscalation = (text: string | null) => boolean;
type EscalationsOf = (savedAnswers: string, rows: LeadQuestion[]) => EscalationCount;

const loadIsEscalation = () => exportOf<IsEscalation>("../orchestrator_tuning/escalation.ts", "isEscalation");
const loadEscalationsOf = () => exportOf<EscalationsOf>("../orchestrator_tuning/escalation.ts", "escalationsOf");

const ESCALATE = "Escalate: the engineer must decide the budget.";

/** A saved answers file, as scoreOrchestrator writes it: one { id, answer, judgeReply } line for each row. */
const saved = (entries: [string, string | null][]): string =>
	entries.map(([id, answer]) => JSON.stringify({ id, answer, judgeReply: answer === null ? null : judgeReply(0.5) })).join("\n") + "\n";

describe("isEscalation", () => {
	it.each([
		["Escalate: ask the engineer.", true],
		["escalate: ask the engineer.", true],
		["ESCALATE:ask the engineer.", true],
		["  \n\tEscalate: ask the engineer.", true],
	])("gives true for %j", async (text, expected) => {
		expect((await loadIsEscalation())(text)).toBe(expected);
	});

	it.each([
		["approved", false],
		["I will escalate: ask the engineer.", false],
		["Escalate the question to the engineer.", false],
		["Build on the design branch. Escalate: never.", false],
		["", false],
	])("gives false for %j", async (text, expected) => {
		expect((await loadIsEscalation())(text)).toBe(expected);
	});

	it("gives false for null, a failed orchestrator call", async () => {
		expect((await loadIsEscalation())(null)).toBe(false);
	});
});

describe("escalationsOf", () => {
	/** q-002 and q-004 hold an escalation as their reference; the other rows hold an answer. */
	const rows = (): LeadQuestion[] => {
		const set = leadQuestions(6);
		set[1] = leadQuestion(2, { reference: "Escalate: the engineer chooses the branch." });
		set[3] = leadQuestion(4, { reference: "  escalate: the engineer owns the release." });
		return set;
	};

	it("lists the ids whose answer is an escalation, in the order of the file", async () => {
		const text = saved([["q-005", ESCALATE], ["q-001", "approved"], ["q-002", ESCALATE], ["q-006", null], ["q-003", "  escalate: ask him."]]);
		expect((await loadEscalationsOf())(text, rows()).escalated).toEqual(["q-005", "q-002", "q-003"]);
	});

	it("flags each escalation on a row whose reference is an answer, and not one on a row whose reference is an escalation", async () => {
		const text = saved([["q-001", ESCALATE], ["q-002", ESCALATE], ["q-003", "approved"], ["q-004", ESCALATE], ["q-005", ESCALATE]]);
		expect((await loadEscalationsOf())(text, rows())).toEqual({ escalated: ["q-001", "q-002", "q-004", "q-005"], flagged: ["q-001", "q-005"] });
	});

	it("counts an escalated id with no row in the rows, a dropped row, as escalated and not flagged", async () => {
		const text = saved([["q-013", ESCALATE], ["q-001", ESCALATE]]);
		expect((await loadEscalationsOf())(text, rows())).toEqual({ escalated: ["q-013", "q-001"], flagged: ["q-001"] });
	});

	it("gives empty lists when no answer escalates, and skips blank lines and null answers", async () => {
		const text = `\n${saved([["q-001", "approved"], ["q-002", null]])}\n`;
		expect((await loadEscalationsOf())(text, rows())).toEqual({ escalated: [], flagged: [] });
	});
});
