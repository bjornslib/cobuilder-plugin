import { describe, expect, it } from "vitest";
import { exportOf } from "../test_support/lead_question_modules.ts";

// Slice 20. The report of two runs on one page: the first run, and the tuned run on the corrected labels.
type Row = { id: string; score: number; note: string };
type Score = { perQuestion: Row[]; mean: number; interval: [number, number]; lengthCorrelation: number | null };
type ReportedRun = { score: Score; model: string; judge: string; promptPath: string };
type TunedRun = ReportedRun & { instructionsFile: string; answersFile: string; examples: number; sessionsUsed: number };
type LabelChangeCounts = { label_right: number; label_wrong: number; drop: number; answer_acceptable: number; no_feedback: number };
type EscalationCount = { escalated: string[]; flagged: string[] };
type Input = { first: ReportedRun; tuned: TunedRun; labelChanges: LabelChangeCounts; escalations: { first: EscalationCount; tuned: EscalationCount } };
type RenderTunedScoreReport = (input: Input) => string;

const load = () => exportOf<RenderTunedScoreReport>("../orchestrator_tuning/tuned_score_report.ts", "renderTunedScoreReport");

const rows = (...entries: [string, number, string][]): Row[] => entries.map(([id, score, note]) => ({ id, score, note }));

const score = (mean: number, interval: [number, number], perQuestion: Row[]): Score => ({ perQuestion, mean, interval, lengthCorrelation: 0.1 });

/** Rows that only add to n. */
const filler = (count: number): Row[] => Array.from({ length: count }, (_, i) => ({ id: `q-1${String(i).padStart(2, "0")}`, score: 0.5, note: "n" }));

const FIRST = score(0.4876, [0.4123, 0.5629], rows(["q-001", 0.9, "First: branch limit missing."], ["q-002", 0.25, "First: other option."], ["q-003", 0.4, "First: row that the engineer dropped."], ...filler(102).map((r): [string, number, string] => [r.id, r.score, r.note])));
const tunedScore = (mean: number, interval: [number, number] = [mean - 0.07, mean + 0.07]): Score =>
	score(mean, interval, [...rows(["q-001", 1, "Tuned: same decision."], ["q-002", 0.75, "Tuned: close enough."]), ...filler(100)]);

const LABELS: LabelChangeCounts = { label_right: 83, label_wrong: 11, drop: 3, answer_acceptable: 5, no_feedback: 8 };

const input = (tuned: Score, over: Partial<Input> = {}): Input => ({
	first: { score: FIRST, model: "orch/model-a", judge: "judge/model-b", promptPath: "probes/answer_quality/judge-prompt.md" },
	tuned: { score: tunedScore(tuned.mean, tuned.interval), model: "orch/model-c", judge: "judge/model-b", promptPath: "probes/answer_quality/judge-prompt.md", instructionsFile: "probes/answer_quality/orchestrator-tuning.json", answersFile: "probes/answer_quality/tuned-answers.jsonl", examples: 14, sessionsUsed: 6 },
	labelChanges: LABELS,
	escalations: { first: { escalated: [], flagged: [] }, tuned: { escalated: [], flagged: [] } },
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

describe("renderTunedScoreReport, the label changes", () => {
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
