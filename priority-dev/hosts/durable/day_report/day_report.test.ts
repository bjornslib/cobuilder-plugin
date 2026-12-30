import { describe, expect, it } from "vitest";
import { exportOf } from "../test_support/host_modules.ts";

// Slice 23: the fold of the host records into the day report. Each source runs on its own, and a failed one makes the report partial.

type Line = { at: number | null; text: string; link?: { kind: string; childId?: string }; sub?: string; warn?: string };
type Report = {
	date: string;
	from: number;
	to: number;
	sections: Record<"ran" | "needsYou" | "reportedDone" | "sentWithoutYou" | "yourDecisions" | "heldBack" | "stillOpen", Line[]>;
	counts: { escalations: number; blockedSteers: number };
	unread: { source: string; cause: string }[];
	tone: "quiet" | "busy" | "partial";
};
type Sources = Record<"leads" | "openItems" | "closedItems" | "steers" | "boardSends", () => Promise<unknown[]>>;
type Build = (sources: Sources, window: { from: number; to: number }, redact: (text: string) => string) => Promise<Report>;

const build = async (sources: Sources, redact = (text: string) => text.replaceAll("sk-secret", "[secret]")) =>
	(await exportOf<Build>("../day_report/day_report.ts", "buildDayReport"))(sources, { from: FROM, to: TO }, redact);

const HOUR = 3_600_000;
const TO = new Date(2026, 11, 26, 12, 20).getTime();
const FROM = TO - 30 * HOUR;
const at = (hours: number) => FROM + hours * HOUR;

const reading = (when: number, status: "working" | "done") => ({ reading: { at: new Date(when).toISOString(), state: "done", result: { status } } });
const lead = (n: number, startedAt: number, extra: object = {}) => ({ childId: `team-lead-${n}`, name: `tl-${n}`, task: `Task ${n}`, startedAt, ...extra });
const gate = (number: number, childId: string, time: number, text: string) => ({ childId, level: "N1", verdict: "ASK", ruleId: "ask-x", actionHash: `h${number}`, readingHash: "r", number, time, text });
const closed = (item: object, reason: string, by: string, closedAt: number) => ({ item, reason, by, closedAt, answer: "" });
const steer = (childId: string, ruleId: string, sentAt: number | null, text: string, extra: object = {}) => ({ childId, ruleId, sentAt, text, at: at(1), actionHash: text, readingHash: "r", followsD1: false, ...extra });

const RECORDS: Record<keyof Sources, unknown[]> = {
	leads: [
		lead(1, at(1), { newest: reading(TO - HOUR, "done"), lastStopAt: TO - HOUR }),
		lead(2, at(-48), { newest: reading(at(-24), "working"), lastStopAt: at(-24) }),
		lead(3, at(-48), { newest: reading(at(-24), "done"), lastStopAt: at(-24) }),
		lead(4, at(-48)),
	],
	openItems: [
		gate(14, "team-lead-2", TO - HOUR / 2, "git push --force"),
		{ ...gate(15, "team-lead-2", at(0.5), "Escalate: which database?"), kind: "question", ruleId: "escalation" },
	],
	closedItems: [
		closed(gate(13, "team-lead-1", at(2), "continue as planned"), "allowed", "engineer", at(3)),
		closed(gate(12, "team-lead-1", at(1), "rm -rf build"), "denied", "engineer", at(4)),
		closed(gate(11, "team-lead-1", at(1), "restart the server"), "withdrawn", "host", at(5)),
		closed(gate(3, "team-lead-1", at(-72), "old decision"), "allowed", "engineer", at(-48)),
		closed({ kind: "process-exit", childId: "team-lead-4", number: 9, time: at(-2), actionHash: "h9" }, "team lead ended", "host", at(1)),
	],
	steers: [
		steer("team-lead-1", "orchestrator-reply", at(6), "run the tests"),
		steer("team-lead-2", "engineer-press", at(6), "pressed steer"),
		steer("team-lead-2", "orchestrator-reply", at(7), "lost steer words", { lostAt: at(8) }),
		steer("team-lead-2", "orchestrator-reply", null, "pending steer"),
		steer("team-lead-2", "orchestrator-reply", at(-1), "yesterday steer"),
	],
	boardSends: [
		{ at: at(9), kind: "board-steer", childId: "team-lead-2", text: "Read board thread 3", by: "host" },
		{ at: at(9), kind: "board-post", text: "pressed board post", by: "engineer" },
		{ at: at(-1), kind: "board-post", text: "old board post", by: "host" },
	],
};

const sourcesOf = (records: Partial<Record<keyof Sources, unknown[] | Error>> = {}): Sources => {
	const entries = Object.entries({ ...RECORDS, ...records }).map(([name, value]) => [
		name,
		async () => {
			if (value instanceof Error) throw value;
			return value;
		},
	]);
	return Object.fromEntries(entries) as Sources;
};
const texts = (lines: Line[]) => lines.map((line) => line.text);
const has = (lines: Line[], ...parts: string[]) => {
	for (const part of parts) expect(texts(lines).join("\n")).toContain(part);
};

describe("buildDayReport sections", () => {
	it("lists what waits, with the item number and the lead name", async () => {
		const { sections } = await build(sourcesOf());
		expect(sections.needsYou).toHaveLength(2);
		has(sections.needsYou, "#14", "tl-2", "git push --force", "#15");
	});

	it("lists what went without the engineer: host board sends and sent steers, never a press, a pending, or an old one", async () => {
		const { sections } = await build(sourcesOf());
		expect(sections.sentWithoutYou).toHaveLength(3);
		has(sections.sentWithoutYou, "run the tests", "lost steer words", "Read board thread 3", "tl-1");
		const lost = sections.sentWithoutYou.find((line) => line.text.includes("lost steer words"));
		expect(lost?.warn).toMatch(/lost/i);
		expect(sections.sentWithoutYou.filter((line) => line.warn !== undefined)).toHaveLength(1);
	});

	it("lists the engineer's own decisions in the window only", async () => {
		const { sections } = await build(sourcesOf());
		expect(sections.yourDecisions).toHaveLength(2);
		has(sections.yourDecisions, "#13", "#12");
	});

	it("lists as held back each gate item of the window that was not allowed, open or closed", async () => {
		const { sections } = await build(sourcesOf());
		expect(sections.heldBack).toHaveLength(3);
		has(sections.heldBack, "git push --force", "rm -rf build", "restart the server");
	});

	it("holds back nothing that opened before the window, open or closed", async () => {
		const { sections } = await build(
			sourcesOf({
				openItems: [gate(20, "team-lead-2", at(-5), "old open push"), gate(21, "team-lead-2", at(2), "new open push")],
				closedItems: [closed(gate(19, "team-lead-1", at(-6), "old denied delete"), "denied", "engineer", at(3))],
			}),
		);
		expect(sections.heldBack).toHaveLength(1);
		has(sections.heldBack, "new open push");
		expect(sections.needsYou).toHaveLength(2);
		has(sections.needsYou, "old open push", "new open push");
	});

	it("names a done report, what ran, and what is still open", async () => {
		const { sections } = await build(sourcesOf());
		expect(sections.reportedDone).toHaveLength(1);
		has(sections.reportedDone, "tl-1");
		expect(sections.ran).toHaveLength(1);
		has(sections.ran, "tl-1", "Task 1");
		expect(sections.stillOpen).toHaveLength(1);
		has(sections.stillOpen, "tl-2", "Task 2", "#15");
	});

	it("counts escalations and blocked steers opened in the window, and is busy", async () => {
		const report = await build(sourcesOf());
		expect(report.counts).toEqual({ escalations: 1, blockedSteers: 4 });
		expect(report.tone).toBe("busy");
		expect(report.unread).toEqual([]);
		expect(report).toMatchObject({ date: "2026-12-26", from: FROM, to: TO });
	});

	it("redacts every line it builds", async () => {
		const report = await build(sourcesOf({ openItems: [gate(16, "team-lead-2", at(1), "deploy with sk-secret")] }));
		expect(JSON.stringify(report)).not.toContain("sk-secret");
		has(report.sections.needsYou, "[secret]");
	});

	it("is quiet when every source is read and holds nothing", async () => {
		const empty = sourcesOf({ leads: [], openItems: [], closedItems: [], steers: [], boardSends: [] });
		const report = await build(empty);
		expect(report.tone).toBe("quiet");
		expect(Object.values(report.sections).flat()).toEqual([]);
	});
});

describe("buildDayReport with an unreadable source", () => {
	it.each(["leads", "openItems", "closedItems", "steers", "boardSends"] as const)("a failing %s is named, redacted, and makes the report partial", async (name) => {
		const report = await build(sourcesOf({ [name]: new Error("disk read failed for sk-secret") }));
		expect(report.tone).toBe("partial");
		expect(report.unread).toEqual([{ source: expect.any(String), cause: expect.stringContaining("disk read failed for [secret]") }]);
		expect(JSON.stringify(report)).not.toContain("sk-secret");
		if (name !== "steers") expect(report.sections.sentWithoutYou.length).toBeGreaterThan(0);
	});

	it("is partial, never quiet, when nothing else holds a line", async () => {
		const report = await build(sourcesOf({ leads: new Error("gone"), openItems: [], closedItems: [], steers: [], boardSends: [] }));
		expect(report.tone).toBe("partial");
	});
});
