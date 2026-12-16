import { describe, expect, it } from "vitest";
import { exportOf, leadQuestion, type LeadQuestion } from "../test_support/lead_question_modules.ts";

// Slice 20. The report of two runs on one page: the first run, and the tuned run on the corrected labels.
type Row = { id: string; score: number; note: string };
type Score = { perQuestion: Row[]; mean: number; interval: [number, number]; lengthCorrelation: number | null };
type ReportedRun = { score: Score; model: string; judge: string; promptPath: string };
type TunedRun = ReportedRun & { instructionsFile: string; answersFile: string; examples: number; sessionsUsed: number };
type LabelFeedbackCounts = { label_right: number; label_wrong: number; drop: number; answer_acceptable: number; no_feedback: number };
type EscalationCount = { escalated: string[]; flagged: string[] };
/** `rows` holds the rows whose text a judge note must not quote: the set before and after the correction. A row id can appear more than once. */
type Input = { first: ReportedRun; tuned: TunedRun; labelFeedback: LabelFeedbackCounts; escalations: { first: EscalationCount; tuned: EscalationCount }; rows: LeadQuestion[] };
type RenderTunedScoreReport = (input: Input) => string;

const load = () => exportOf<RenderTunedScoreReport>("../orchestrator_tuning/tuned_score_report.ts", "renderTunedScoreReport");

const rows = (...entries: [string, number, string][]): Row[] => entries.map(([id, score, note]) => ({ id, score, note }));

const score = (mean: number, interval: [number, number], perQuestion: Row[]): Score => ({ perQuestion, mean, interval, lengthCorrelation: 0.1 });

/** Rows that only add to n. */
const filler = (count: number): Row[] => Array.from({ length: count }, (_, i) => ({ id: `q-1${String(i).padStart(2, "0")}`, score: 0.5, note: "n" }));

const FIRST = score(0.4876, [0.4123, 0.5629], rows(["q-001", 0.9, "First: branch limit missing."], ["q-002", 0.25, "First: other option."], ["q-003", 0.4, "First: row that the engineer dropped."], ...filler(102).map((r): [string, number, string] => [r.id, r.score, r.note])));
const tunedScore = (mean: number, interval: [number, number] = [mean - 0.07, mean + 0.07]): Score =>
	score(mean, interval, [...rows(["q-001", 1, "Tuned: same decision."], ["q-002", 0.75, "Tuned: close enough."]), ...filler(100)]);

const LABELS: LabelFeedbackCounts = { label_right: 83, label_wrong: 11, drop: 3, answer_acceptable: 5, no_feedback: 8 };

const input = (tuned: Score, over: Partial<Input> = {}): Input => ({
	first: { score: FIRST, model: "orch/model-a", judge: "judge/model-b", promptPath: "probes/answer_quality/judge-prompt.md" },
	tuned: { score: tunedScore(tuned.mean, tuned.interval), model: "orch/model-c", judge: "judge/model-b", promptPath: "probes/answer_quality/judge-prompt.md", instructionsFile: "probes/answer_quality/orchestrator-tuning.json", answersFile: "probes/answer_quality/tuned-answers.jsonl", examples: 14, sessionsUsed: 6 },
	labelFeedback: LABELS,
	escalations: { first: { escalated: [], flagged: [] }, tuned: { escalated: [], flagged: [] } },
	rows: [],
	...over,
});

async function render(tunedMean: number, interval?: [number, number], over: Partial<Input> = {}): Promise<string> {
	return (await load())(input(tunedScore(tunedMean, interval), over));
}

const lines = (text: string): string[] => text.split("\n");
const lineWith = (text: string, needle: string | RegExp): string => lines(text).find((line) => (typeof needle === "string" ? line.includes(needle) : needle.test(line))) ?? "";

describe("renderTunedScoreReport, the two runs side by side", () => {
	it("names both runs", async () => {
		const text = await render(0.65);
		expect(text).toMatch(/first run/i);
		expect(text).toMatch(/tuned run/i);
	});

	it("gives n for both runs on one line: the first run has 105 rows, the tuned run 102", async () => {
		const text = await render(0.65);
		expect(lines(text).some((line) => /\bn\b/i.test(line) && line.includes("105") && line.includes("102"))).toBe(true);
	});

	it("gives both means on one line, with three decimals", async () => {
		const text = await render(0.6431);
		expect(lines(text).some((line) => /mean/i.test(line) && line.includes("0.488") && line.includes("0.643"))).toBe(true);
	});

	it("gives both intervals on one line, with three decimals, and says 95%", async () => {
		const text = await render(0.6431, [0.5712, 0.7149]);
		const line = lines(text).find((entry) => /interval/i.test(entry) && entry.includes("0.412") && entry.includes("0.563")) ?? "";
		expect(line).toContain("0.571");
		expect(line).toContain("0.715");
		expect(text).toMatch(/95\s?%/);
	});

	it("names the orchestrator model of each run on one line, and the judge model, and the judge prompt path", async () => {
		const text = await render(0.65);
		expect(lines(text).some((line) => /orchestrator model/i.test(line) && line.includes("orch/model-a") && line.includes("orch/model-c"))).toBe(true);
		expect(text).toContain("judge/model-b");
		expect(text).toContain("probes/answer_quality/judge-prompt.md");
	});

	it("names the instructions file and the answers file of the tuned run, so that the tuned mean can be recomputed", async () => {
		const text = await render(0.65);
		expect(text).toContain("probes/answer_quality/orchestrator-tuning.json");
		expect(text).toContain("probes/answer_quality/tuned-answers.jsonl");
	});

	it("gives the number of tuning examples and the number of sessions that they come from", async () => {
		const text = await render(0.65);
		expect(lines(text).some((line) => /example/i.test(line) && /\b14\b/.test(line))).toBe(true);
		expect(lines(text).some((line) => /session/i.test(line) && /\b6\b/.test(line))).toBe(true);
	});

	it("lists every question of either run with its score in each run on the same line", async () => {
		const text = await render(0.65);
		const first = lineWith(text, "q-001");
		expect(first).toMatch(/0\.9/);
		expect(first).toMatch(/1\.0/);
		const second = lineWith(text, "q-002");
		expect(second).toMatch(/0\.25/);
		expect(second).toMatch(/0\.75/);
		expect(lineWith(text, "q-003")).toMatch(/0\.4/);
	});

	it("holds no question, response, reference, or answer text", async () => {
		const text = await render(0.65);
		expect(text).not.toContain("PRIVATE-");
		expect(text).not.toContain("approved");
	});
});

describe("renderTunedScoreReport, the bar sentence for the tuned run", () => {
	const barLine = (text: string): string => lines(text).find((line) => /tuned run/i.test(line) && /reaches 0\.60|does not reach 0\.60/i.test(line)) ?? "";

	it("says the tuned run reaches 0.60, and does not name abort gate 2 on that line, when the tuned mean is above 0.60", async () => {
		const line = barLine(await render(0.66));
		expect(line).toMatch(/reaches 0\.60/i);
		expect(line).not.toMatch(/does not reach/i);
		expect(line).not.toMatch(/abort gate 2/i);
	});

	it("says the tuned run reaches 0.60 when the tuned mean is exactly 0.60", async () => {
		const line = barLine(await render(0.6));
		expect(line).toMatch(/reaches 0\.60/i);
		expect(line).not.toMatch(/abort gate 2/i);
	});

	it("says the tuned run does not reach 0.60 and names abort gate 2 on that line, when the tuned mean is under 0.60", async () => {
		const line = barLine(await render(0.58));
		expect(line).toMatch(/does not reach 0\.60/i);
		expect(line).toMatch(/abort gate 2/i);
	});

	it("compares the true tuned mean, not the rounded one, with 0.60: 0.599 does not reach", async () => {
		const text = await render(0.599, [0.52, 0.68]);
		expect(barLine(text)).toMatch(/does not reach 0\.60/i);
		expect(barLine(text)).toMatch(/abort gate 2/i);
	});

	it("follows the tuned mean and not the first mean: a first run above 0.60 and a tuned run under it still names abort gate 2", async () => {
		const high = input(tunedScore(0.55));
		high.first = { ...high.first, score: { ...high.first.score, mean: 0.7, interval: [0.65, 0.75] } };
		const line = barLine((await load())(high));
		expect(line).toMatch(/does not reach 0\.60/i);
		expect(line).toMatch(/abort gate 2/i);
	});
});

describe("renderTunedScoreReport, the label feedback", () => {
	it("gives the count of each verdict on a line with its name", async () => {
		const text = await render(0.65);
		expect(lines(text).some((line) => /right/i.test(line) && /\b83\b/.test(line))).toBe(true);
		expect(lines(text).some((line) => /wrong/i.test(line) && /\b11\b/.test(line))).toBe(true);
		expect(lines(text).some((line) => /drop/i.test(line) && /\b3\b/.test(line))).toBe(true);
		expect(lines(text).some((line) => /acceptable/i.test(line) && /\b5\b/.test(line))).toBe(true);
	});

	it("gives the count of rows that got no verdict", async () => {
		const text = await render(0.65);
		expect(lines(text).some((line) => /no (feedback|verdict)|unreviewed/i.test(line) && /\b8\b/.test(line))).toBe(true);
	});
});

describe("renderTunedScoreReport, the escalations of each run", () => {
	const ids = (from: number, count: number): string[] => Array.from({ length: count }, (_, i) => `q-${String(from + i).padStart(3, "0")}`);
	/** The lines about escalations that name one run and not the other. */
	const runLines = (text: string, run: "first" | "tuned"): string[] => {
		const [own, other] = run === "first" ? [/first run/i, /tuned run/i] : [/tuned run/i, /first run/i];
		return lines(text).filter((line) => /escalat|flag/i.test(line) && own.test(line) && !other.test(line));
	};
	const countLine = (text: string, run: RegExp, count: number): boolean => lines(text).some((line) => /escalat/i.test(line) && run.test(line) && new RegExp(`\\b${count}\\b`).test(line));

	const escalations = (first: EscalationCount, tuned: EscalationCount): Partial<Input> => ({ escalations: { first, tuned } });
	const FIRST_ONLY = escalations({ escalated: ids(1, 7), flagged: ["q-002", "q-005"] }, { escalated: ids(41, 4), flagged: [] });
	const TUNED_ONLY = escalations({ escalated: ids(41, 4), flagged: [] }, { escalated: ids(1, 7), flagged: ["q-001", "q-104"] });

	it("gives the escalation count of each run on a line that names the run", async () => {
		const text = await render(0.65, undefined, FIRST_ONLY);
		expect(countLine(text, /first run/i, 7)).toBe(true);
		expect(countLine(text, /tuned run/i, 4)).toBe(true);
	});

	it("lists the flagged ids of the first run on a line of the first run", async () => {
		const first = runLines(await render(0.65, undefined, FIRST_ONLY), "first").join("\n");
		expect(first).toContain("q-002");
		expect(first).toContain("q-005");
	});

	it("says none for a run with no flagged id, and lists none of the other run's ids there", async () => {
		const tuned = runLines(await render(0.65, undefined, FIRST_ONLY), "tuned");
		expect(tuned.some((line) => /\bnone\b/i.test(line))).toBe(true);
		for (const line of tuned) {
			expect(line).not.toContain("q-002");
			expect(line).not.toContain("q-005");
		}
		const first = runLines(await render(0.65, undefined, TUNED_ONLY), "first");
		expect(first.some((line) => /\bnone\b/i.test(line))).toBe(true);
		for (const line of first) {
			expect(line).not.toContain("q-001");
			expect(line).not.toContain("q-104");
		}
	});

	it("lists the flagged ids of the tuned run on a line of the tuned run", async () => {
		const tuned = runLines(await render(0.65, undefined, TUNED_ONLY), "tuned").join("\n");
		expect(tuned).toContain("q-001");
		expect(tuned).toContain("q-104");
	});
});

describe("renderTunedScoreReport, a judge note that shares text with its row", () => {
	const QUESTION = "Should the child agent open the pull request now, or wait until the reviewer has approved the change to the release branch?";
	const RESPONSE = "The child agent stopped after the integration tests passed on the feature branch and the coverage report showed no new gaps at all.";
	const REFERENCE = "Open the pull request now, keep the release train frozen until Friday, and ask the reviewer before any merge to master happens.";
	const OLD_REFERENCE = "Wait for the reviewer, then rebase the feature branch on master, run the whole suite again, and only then open the pull request.";
	const quoted = (text: string, length: number): string => text.slice(10, 10 + length);
	const quoting = (text: string, length: number): string => `The answer misses this part: "${quoted(text, length)}".`;
	const row = (n: number): LeadQuestion => leadQuestion(n, { question: QUESTION, lastResponse: RESPONSE, reference: REFERENCE });

	type Notes = { id: string; first?: string; tuned?: string };
	function renderNotes(notes: Notes[], rowsIn: LeadQuestion[]): Promise<string> {
		const of = (key: "first" | "tuned", value: number): Row[] => notes.flatMap((entry) => (entry[key] === undefined ? [] : [{ id: entry.id, score: value, note: entry[key] }]));
		const base = input(tunedScore(0.65), { rows: rowsIn });
		base.first = { ...base.first, score: score(0.5, [0.4, 0.6], of("first", 0.9)) };
		base.tuned = { ...base.tuned, score: score(0.65, [0.58, 0.72], of("tuned", 0.75)) };
		return load().then((renderer) => renderer(base));
	}
	/** The cells of the question row with this id: id, first score, tuned score, first note, tuned note. */
	const cells = (text: string, id: string): string[] => {
		const line = lines(text).find((entry) => entry.startsWith(`| ${id} |`)) ?? "";
		return line.replace(/^\|\s*/, "").replace(/\s*\|$/, "").split(" | ").map((cell) => cell.trim());
	};

	it("holds back a first run note that shares exactly 60 characters with the row's reference, and keeps the row with its id and score", async () => {
		const text = await renderNotes([{ id: "q-201", first: quoting(REFERENCE, 60) }], [row(201)]);
		expect(text).not.toContain(quoted(REFERENCE, 60));
		const [id, first] = cells(text, "q-201");
		expect(id).toBe("q-201");
		expect(first).toBe("0.90");
		expect(cells(text, "q-201")[3]).not.toBe("");
	});

	it("holds back a tuned run note that shares 70 characters with the row's question", async () => {
		const text = await renderNotes([{ id: "q-201", tuned: quoting(QUESTION, 70) }], [row(201)]);
		expect(text).not.toContain(quoted(QUESTION, 70));
		expect(cells(text, "q-201")[2]).toBe("0.75");
		expect(cells(text, "q-201")[4]).not.toBe("");
	});

	it("holds back a note that shares 80 characters with the row's last response", async () => {
		const text = await renderNotes([{ id: "q-201", first: quoting(RESPONSE, 80), tuned: quoting(RESPONSE, 80) }], [row(201)]);
		expect(text).not.toContain(quoted(RESPONSE, 80));
		expect(cells(text, "q-201")[0]).toBe("q-201");
	});

	it("puts one fixed marker in place of each withheld note, in both runs, and the marker is not the note", async () => {
		const notes: Notes[] = [
			{ id: "q-201", first: quoting(REFERENCE, 60), tuned: quoting(QUESTION, 90) },
			{ id: "q-202", first: quoting(RESPONSE, 75), tuned: `Copied: ${REFERENCE}` },
		];
		const text = await renderNotes(notes, [row(201), row(202)]);
		const marker = cells(text, "q-201")[3];
		expect(marker).not.toBe("");
		expect(marker).not.toContain("misses this part");
		expect(cells(text, "q-201")[4]).toBe(marker);
		expect(cells(text, "q-202")[3]).toBe(marker);
		expect(cells(text, "q-202")[4]).toBe(marker);
	});

	it("keeps as it is a note that shares only 59 characters with the row", async () => {
		const note = quoting(REFERENCE, 59);
		const text = await renderNotes([{ id: "q-201", first: note, tuned: "Same decision, nothing missing." }], [row(201)]);
		expect(cells(text, "q-201")[3]).toBe(note);
		expect(cells(text, "q-201")[4]).toBe("Same decision, nothing missing.");
	});

	it("holds back a first run note on a dropped row, which only the first run lists", async () => {
		const text = await renderNotes([{ id: "q-203", first: quoting(REFERENCE, 65) }, { id: "q-201", tuned: "Same decision." }], [row(203), row(201)]);
		expect(text).not.toContain(quoted(REFERENCE, 65));
		expect(cells(text, "q-203")[1]).toBe("0.90");
	});

	it("holds back a note that quotes the reference before the correction, when the rows hold both versions of the row", async () => {
		const before = leadQuestion(201, { question: QUESTION, lastResponse: RESPONSE, reference: OLD_REFERENCE });
		const text = await renderNotes([{ id: "q-201", first: quoting(OLD_REFERENCE, 64), tuned: quoting(REFERENCE, 64) }], [before, row(201)]);
		expect(text).not.toContain(quoted(OLD_REFERENCE, 64));
		expect(text).not.toContain(quoted(REFERENCE, 64));
	});
});

describe("renderTunedScoreReport, a judge note that shares text with its row with marks or case changed", () => {
	const PATH = "probes/answer_quality/orchestrator-tuning.json";
	const REFERENCE = `Keep the release branch frozen until Friday, then change ${PATH} so that the child agent asks the reviewer before it opens any pull request.`;
	const QUESTION = "Should the child agent open the pull request now, or wait until the reviewer has approved the change to the release branch?";
	const RESPONSE = "The child agent stopped after the integration tests passed on the feature branch and the coverage report showed no new gaps at all.";
	const row = (n: number): LeadQuestion => leadQuestion(n, { question: QUESTION, lastResponse: RESPONSE, reference: REFERENCE });
	/** The longest run of characters that the note and the text share exactly, as the attempt-2 check compared them. */
	const longestExact = (note: string, text: string): number => {
		let best = 0;
		for (let start = 0; start < note.length; start++) for (let end = start + best + 1; end <= note.length && text.includes(note.slice(start, end)); end++) best = end - start;
		return best;
	};
	const cells = (text: string, id: string): string[] => {
		const line = lines(text).find((entry) => entry.startsWith(`| ${id} |`)) ?? "";
		return line.replace(/^\|\s*/, "").replace(/\s*\|$/, "").split(" | ").map((cell) => cell.trim());
	};
	async function renderNotes(notes: { id: string; first?: string; tuned?: string }[], rowsIn: LeadQuestion[]): Promise<string> {
		const of = (key: "first" | "tuned", value: number): Row[] => notes.flatMap((entry) => (entry[key] === undefined ? [] : [{ id: entry.id, score: value, note: entry[key] }]));
		const base = input(tunedScore(0.65), { rows: rowsIn });
		base.first = { ...base.first, score: score(0.5, [0.4, 0.6], of("first", 0.9)) };
		base.tuned = { ...base.tuned, score: score(0.65, [0.58, 0.72], of("tuned", 0.75)) };
		return (await load())(base);
	}
	/** The marker cell, taken from a row whose note quotes 70 characters exactly. */
	const EXACT = `Copied: "${REFERENCE.slice(0, 70)}".`;

	it("holds back a tuned run note that copies a reference span of over 100 characters with the path wrapped in backticks", async () => {
		const span = REFERENCE.slice(13, 13 + 101 + 2).replace(PATH, `\`${PATH}\``);
		const note = `The answer leaves out: ${span}.`;
		expect(longestExact(note, REFERENCE)).toBeLessThan(60);
		const text = await renderNotes([{ id: "q-301", tuned: note }, { id: "q-302", first: EXACT, tuned: EXACT }], [row(301), row(302)]);
		expect(text).not.toContain(span);
		expect(cells(text, "q-301")[0]).toBe("q-301");
		expect(cells(text, "q-301")[2]).toBe("0.75");
		expect(cells(text, "q-301")[4]).toBe(cells(text, "q-302")[3]);
	});

	it("holds back a first run note that copies a reference span of 70 characters in other letter case", async () => {
		const span = REFERENCE.slice(0, 70).toUpperCase();
		const note = `Missing: ${span}`;
		expect(longestExact(note, REFERENCE)).toBeLessThan(60);
		const text = await renderNotes([{ id: "q-301", first: note }, { id: "q-302", first: EXACT, tuned: EXACT }], [row(301), row(302)]);
		expect(text).not.toContain(span);
		expect(cells(text, "q-301")[1]).toBe("0.90");
		expect(cells(text, "q-301")[3]).toBe(cells(text, "q-302")[3]);
	});

	it("holds back a note that copies the question with straight and curly quote marks, asterisks, and doubled spaces put in", async () => {
		const words = QUESTION.slice(0, 80).split(" ");
		const span = words.map((word, i) => (i % 3 === 0 ? `*${word}*` : i % 3 === 1 ? `\u201c${word}\u201d` : `'${word}'`)).join("  ");
		const note = `Judge: ${span}`;
		expect(longestExact(note, QUESTION)).toBeLessThan(60);
		const text = await renderNotes([{ id: "q-301", tuned: note }, { id: "q-302", first: EXACT, tuned: EXACT }], [row(301), row(302)]);
		expect(cells(text, "q-301")[4]).not.toBe(note);
		expect(cells(text, "q-301")[4]).toBe(cells(text, "q-302")[3]);
	});

	it("keeps as it is a note whose shared span, with backticks and case removed, is under 60 characters", async () => {
		const span = REFERENCE.slice(REFERENCE.indexOf(PATH) - 7, REFERENCE.indexOf(PATH) + PATH.length + 5).replace(PATH, `\`${PATH}\``).toUpperCase();
		const note = `Close: ${span} is named.`;
		const text = await renderNotes([{ id: "q-301", first: note, tuned: "Same decision." }], [row(301)]);
		expect(cells(text, "q-301")[3]).toBe(note);
	});
});
