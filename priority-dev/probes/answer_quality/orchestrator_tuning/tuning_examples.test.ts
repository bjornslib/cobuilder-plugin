import { describe, expect, it } from "vitest";
import { exportOf, leadQuestion, type LeadQuestion } from "../test_support/lead_question_modules.ts";
import { piSession, piSessionEndingInStop, type SessionEntry } from "../test_support/pi_session_entries.ts";

// Slice 20. Tuning material comes only from Pi sessions that the question set does not hold.
type TuningExample = { sessionFile: string; question: string; lastResponse: string; reply: string };
type Session = { file: string; entries: SessionEntry[] };
type Collected = { examples: TuningExample[]; sessionsUsed: string[]; skipped: Record<string, number> };
type CollectTuningExamples = (sessions: Session[], set: LeadQuestion[], options?: { limit?: number }) => Collected;

const load = () => exportOf<CollectTuningExamples>("../orchestrator_tuning/tuning_examples.ts", "collectTuningExamples");

/** 60 and more characters of text that a reference and a reply can share. */
const TEXT = "Build on the design branch, keep the release train frozen until Friday, and ask the reviewer before any merge to master happens.";
const WINDOW = 60;

/** A stop response that asks the engineer something. */
const response = (tag: string): string => `EXAMPLE-RESPONSE-${tag}: the child stopped after the tests passed. Should it open the pull request now?`;

/** The set: three rows whose sessions sit in /sessions/. Row 1 holds a stop that ends in a question. */
const setRows = (over: Partial<LeadQuestion> = {}): LeadQuestion[] => [
	leadQuestion(1, { lastResponse: response("in-set-1"), reference: TEXT, ...over }),
	leadQuestion(2),
	leadQuestion(3),
];

const outside = (name: string, ...stops: { response: string; reply: string }[]): Session => ({ file: `/sessions/outside/${name}.jsonl`, entries: piSession(stops) });

async function collect(sessions: Session[], set: LeadQuestion[] = setRows(), options?: { limit?: number }): Promise<Collected> {
	return (await load())(sessions, set, options);
}

describe("collectTuningExamples, the examples that it takes", () => {
	it("takes each stop that the engineer answers in a session outside the set, in the order of the sessions and then of the stops", async () => {
		const result = await collect([
			outside("a", { response: response("a1"), reply: "Yes, open it." }, { response: response("a2"), reply: "No, wait for the review." }),
			outside("b", { response: response("b1"), reply: "Keep the budget as chosen." }),
		]);
		expect(result.examples).toEqual([
			{ sessionFile: "/sessions/outside/a.jsonl", question: response("a1"), lastResponse: response("a1"), reply: "Yes, open it." },
			{ sessionFile: "/sessions/outside/a.jsonl", question: response("a2"), lastResponse: response("a2"), reply: "No, wait for the review." },
			{ sessionFile: "/sessions/outside/b.jsonl", question: response("b1"), lastResponse: response("b1"), reply: "Keep the budget as chosen." },
		]);
	});

	it("reports the sessions that gave at least one example, once each", async () => {
		const result = await collect([
			outside("a", { response: response("a1"), reply: "Yes." }, { response: response("a2"), reply: "No." }),
			outside("b", { response: response("b1"), reply: "Later." }),
			outside("empty"),
		]);
		expect(result.sessionsUsed).toEqual(["/sessions/outside/a.jsonl", "/sessions/outside/b.jsonl"]);
	});

	it("stops at the limit, and keeps the first examples", async () => {
		const result = await collect(
			[outside("a", { response: response("a1"), reply: "One." }, { response: response("a2"), reply: "Two." }), outside("b", { response: response("b1"), reply: "Three." })],
			setRows(),
			{ limit: 2 },
		);
		expect(result.examples.map((example) => example.reply)).toEqual(["One.", "Two."]);
		expect(result.sessionsUsed).toEqual(["/sessions/outside/a.jsonl"]);
	});

	it("keeps the first copy of a stop that two outside sessions hold, as a fork copies its parent", async () => {
		const stop = { response: response("fork"), reply: "Go ahead." };
		const result = await collect([outside("parent", stop), outside("fork", stop)]);
		expect(result.examples).toHaveLength(1);
		expect(result.examples[0].sessionFile).toBe("/sessions/outside/parent.jsonl");
		expect(result.skipped.duplicate_stop).toBe(1);
		expect(result.sessionsUsed).toEqual(["/sessions/outside/parent.jsonl"]);
	});
});

describe("collectTuningExamples, a session that the set holds", () => {
	it("gives no example from a session whose file is the sessionFile of a row of the set, and counts the session as session_in_set", async () => {
		const set = setRows();
		const inSet: Session = { file: set[1].sessionFile, entries: piSession([{ response: response("held-1"), reply: "Held reply." }, { response: response("held-2"), reply: "Held reply two." }]) };
		const result = await collect([inSet, outside("a", { response: response("a1"), reply: "Fine." })], set);
		expect(result.examples.map((example) => example.reply)).toEqual(["Fine."]);
		expect(result.sessionsUsed).toEqual(["/sessions/outside/a.jsonl"]);
		expect(result.skipped.session_in_set).toBe(1);
	});

	it("treats a file with the same name as a sessionFile of the set, in another folder, as a session of the set", async () => {
		const set = setRows();
		const name = set[2].sessionFile.split("/").at(-1) as string;
		const copy: Session = { file: `/backup/pi/${name}`, entries: piSession([{ response: response("copy-1"), reply: "Copied reply." }]) };
		const result = await collect([copy], set);
		expect(result.examples).toEqual([]);
		expect(result.sessionsUsed).toEqual([]);
		expect(result.skipped.session_in_set).toBe(1);
	});

	it("gives no example whose session is a session of the set, for any mix of sessions", async () => {
		const set = [leadQuestion(1), leadQuestion(2), leadQuestion(3)];
		const sessions: Session[] = [
			{ file: set[0].sessionFile, entries: piSession([{ response: response("x1"), reply: "R1." }]) },
			outside("a", { response: response("a1"), reply: "R2." }),
			{ file: set[2].sessionFile, entries: piSession([{ response: response("x3"), reply: "R3." }]) },
			outside("b", { response: response("b1"), reply: "R4." }),
		];
		const result = await collect(sessions, set);
		const inSet = new Set(set.map((row) => row.sessionFile));
		expect(result.examples.map((example) => example.reply)).toEqual(["R2.", "R4."]);
		for (const example of result.examples) expect(inSet.has(example.sessionFile)).toBe(false);
		for (const file of result.sessionsUsed) expect(inSet.has(file)).toBe(false);
	});

	it("gives no example from a stop that the set holds, when an outside session copies it, and counts it as stop_in_set", async () => {
		const set = setRows();
		const result = await collect([outside("fork-of-set", { response: response("in-set-1"), reply: "Short." }, { response: response("own"), reply: "Own reply." })], set);
		expect(result.examples.map((example) => example.reply)).toEqual(["Own reply."]);
		expect(result.skipped.stop_in_set).toBe(1);
	});

	it("matches a copied stop in the set even when the white space differs", async () => {
		const set = setRows();
		const spaced = response("in-set-1").replace(/ /g, "\n  ");
		const result = await collect([outside("fork-of-set", { response: spaced, reply: "Short." })], set);
		expect(result.examples).toEqual([]);
		expect(result.skipped.stop_in_set).toBe(1);
	});
});

describe("collectTuningExamples, a reply that shares 60 characters with a reference of the set", () => {
	it("rejects an example whose reply shares exactly 60 characters with a reference, and counts it as reply_shares_text_with_reference", async () => {
		const result = await collect([outside("a", { response: response("a1"), reply: `Yes. ${TEXT.slice(0, WINDOW)} Thanks.` })]);
		expect(result.examples).toEqual([]);
		expect(result.skipped.reply_shares_text_with_reference).toBe(1);
	});

	it("keeps an example whose reply shares only 59 characters with a reference", async () => {
		expect(TEXT[WINDOW - 1]).not.toBe("X");
		const result = await collect([outside("a", { response: response("a1"), reply: `Yes. ${TEXT.slice(0, WINDOW - 1)}X` })]);
		expect(result.examples).toHaveLength(1);
		expect(result.skipped.reply_shares_text_with_reference ?? 0).toBe(0);
	});

	it("compares with the white space collapsed: a reference with line breaks matches a reply with spaces", async () => {
		const set = setRows({ reference: TEXT.replace(/ /g, "\n") });
		const result = await collect([outside("a", { response: response("a1"), reply: TEXT.slice(0, 80) })], set);
		expect(result.examples).toEqual([]);
		expect(result.skipped.reply_shares_text_with_reference).toBe(1);
	});

	it("checks the reply against the reference of every row, not only the first", async () => {
		const set = setRows({ reference: "Option 2." });
		set[2] = leadQuestion(3, { reference: `Different words: ${TEXT.slice(10, 90)} and more.` });
		const result = await collect([outside("a", { response: response("a1"), reply: TEXT.slice(10, 90) })], set);
		expect(result.examples).toEqual([]);
		expect(result.skipped.reply_shares_text_with_reference).toBe(1);
	});

	it("keeps a short reply that equals a short reference, because no 60 characters are shared", async () => {
		const set = setRows({ reference: "Option 2." });
		const result = await collect([outside("a", { response: response("a1"), reply: "Option 2." })], set);
		expect(result.examples).toHaveLength(1);
	});

	it("drops only the leaking stop of a session, and still uses the session for its other stop", async () => {
		const result = await collect([outside("a", { response: response("a1"), reply: TEXT }, { response: response("a2"), reply: "Fine." })]);
		expect(result.examples.map((example) => example.reply)).toEqual(["Fine."]);
		expect(result.sessionsUsed).toEqual(["/sessions/outside/a.jsonl"]);
	});

	it("does not name a session as used when all its stops leak", async () => {
		const result = await collect([outside("a", { response: response("a1"), reply: TEXT })]);
		expect(result.sessionsUsed).toEqual([]);
	});
});

describe("collectTuningExamples, sessions and stops that give nothing", () => {
	it("skips an automated session, and counts it as automated_session", async () => {
		const automated: Session = { file: "/sessions/outside/auto.jsonl", entries: piSession([{ response: response("auto"), reply: "Done." }], "# Task: write the tests for slice 4") };
		const result = await collect([automated]);
		expect(result.examples).toEqual([]);
		expect(result.skipped.automated_session).toBe(1);
	});

	it("skips a file that is not a Pi session, and counts it as file_is_not_a_pi_session", async () => {
		const result = await collect([{ file: "/sessions/outside/other.jsonl", entries: [{ type: "message", id: "e1" }] }]);
		expect(result.examples).toEqual([]);
		expect(result.skipped.file_is_not_a_pi_session).toBe(1);
	});

	it("adds the reasons of the stop reader: a slash command as the next message, and a stop with no next message", async () => {
		const result = await collect([
			outside("a", { response: response("a1"), reply: "/compact now" }),
			{ file: "/sessions/outside/b.jsonl", entries: piSessionEndingInStop(response("b1")) },
		]);
		expect(result.examples).toEqual([]);
		expect(result.skipped.next_message_slash_command).toBe(1);
		expect(result.skipped.no_next_user_message).toBe(1);
	});

	it("gives nothing for no sessions", async () => {
		expect(await collect([])).toEqual({ examples: [], sessionsUsed: [], skipped: {} });
	});

	it("never changes the sessions or the set that it is given", async () => {
		const set = setRows();
		const sessions = [outside("a", { response: response("a1"), reply: "Yes." })];
		const before = JSON.stringify([sessions, set]);
		await collect(sessions, set);
		expect(JSON.stringify([sessions, set])).toBe(before);
	});
});
