import { type ReportLine, type Records, sectionsOf } from "./report_lines.ts";
import type { ReportSources } from "./report_sources.ts";

export type { ReportLine, ReportLink } from "./report_lines.ts";

export type SectionName = "ran" | "needsYou" | "reportedDone" | "sentWithoutYou" | "yourDecisions" | "heldBack" | "stillOpen";

/** One report of the host records for the time from `from` (not included) to `to`. Code builds it, and no model writes a word of it. */
export type DayReport = {
	date: string;
	from: number;
	to: number;
	sections: Record<SectionName, ReportLine[]>;
	counts: { escalations: number; blockedSteers: number };
	unread: { source: string; cause: string }[];
	tone: "quiet" | "busy" | "partial";
};

export type Window = { from: number; to: number };

const SOURCE_NAMES: Record<keyof ReportSources, string> = {
	leads: "team leads",
	openItems: "open items",
	closedItems: "closed items",
	steers: "steers",
	boardSends: "board sends",
};

/** The host-local calendar date of a time, as YYYY-MM-DD. */
export function dayOf(time: number): string {
	const date = new Date(time);
	const two = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** Read each source on its own. A source that fails gives no records and one entry of `unread`. */
async function readAll(sources: ReportSources, redact: (text: string) => string): Promise<{ records: Records; unread: DayReport["unread"] }> {
	const unread: DayReport["unread"] = [];
	const entries = (Object.keys(SOURCE_NAMES) as (keyof ReportSources)[]).map(async (key) => {
		try {
			return [key, await sources[key]()];
		} catch (error) {
			unread.push({ source: SOURCE_NAMES[key], cause: redact(error instanceof Error ? error.message : String(error)) });
			return [key, []];
		}
	});
	return { records: Object.fromEntries(await Promise.all(entries)) as Records, unread };
}

/** The items that opened in the window, open or closed. */
function openedIn(records: Records, within: (time: number | undefined) => boolean) {
	return [...records.openItems, ...records.closedItems.map((record) => record.item)].filter((item) => within(item.time));
}

export async function buildDayReport(sources: ReportSources, { from, to }: Window, redact: (text: string) => string): Promise<DayReport> {
	const { records, unread } = await readAll(sources, redact);
	const within = (time: number | null | undefined) => typeof time === "number" && time > from && time <= to;
	const opened = openedIn(records, within);
	const sections = sectionsOf(records, within);
	for (const line of Object.values(sections).flat()) {
		line.text = redact(line.text);
		if (line.sub !== undefined) line.sub = redact(line.sub);
	}
	const counts = {
		escalations: opened.filter((item) => item.kind === "question" && item.ruleId === "escalation").length,
		blockedSteers: opened.filter((item) => item.kind === undefined && item.childId !== undefined).length,
	};
	const held = Object.values(sections).some((lines) => lines.length > 0);
	const tone = unread.length > 0 ? "partial" : held ? "busy" : "quiet";
	return { date: dayOf(to), from, to, sections, counts, unread, tone };
}
