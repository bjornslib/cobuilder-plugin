import type { DayReport, ReportLine, SectionName } from "./day_report.ts";
import { clockOf } from "./report_lines.ts";

/** The sections in the order of the web page: the title and the words of an empty section. */
const SECTIONS: [SectionName, string, string][] = [
	["needsYou", "Waits for you", "Nothing waited for you."],
	["sentWithoutYou", "Sent without you", "Nothing went without you."],
	["heldBack", "Held back", "Nothing was held back."],
	["reportedDone", "Reported done, not checked", "No job reported done."],
	["yourDecisions", "Your decisions", "You decided nothing."],
	["stillOpen", "Still open", "No job is open."],
	["ran", "What ran", "No team lead ran."],
];

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const some = (count: number, one: string, many: string) => (count === 0 ? [] : [count === 1 ? one : many.replace("#", String(count))]);

function summaryOf({ sections, tone }: DayReport): string {
	if (tone === "quiet") return "A quiet day. All sources were read.";
	const parts = [
		...some(sections.needsYou.length, "1 item waits for you.", "# items wait for you."),
		...some(sections.sentWithoutYou.length, "1 steer went without you.", "# steers went without you."),
		...some(sections.heldBack.length, "1 was held back.", "# were held back."),
		...some(sections.reportedDone.length, "1 job reports done.", "# jobs report done."),
		...some(sections.yourDecisions.length, "You decided 1 item.", "You decided # items."),
	];
	return parts.join(" ");
}

function titleOf(date: string): string {
	const [year, month, day] = date.split("-").map(Number) as [number, number, number];
	return `Day report, ${DAYS[new Date(year, month - 1, day).getDay()]} ${day} ${MONTHS[month - 1]}`;
}

const windowTime = (time: number) => `${DAYS[new Date(time).getDay()]} ${clockOf(time)}`;

function failures({ unread }: DayReport): string[] {
	if (unread.length === 0) return [];
	const head = `${unread.length} ${unread.length === 1 ? "source" : "sources"} could not be read. This report is not complete.`;
	return [head, ...unread.map(({ source, cause }) => `- ${source}: ${cause}`)];
}

function lineText({ at, text, sub, warn }: ReportLine): string {
	const note = [sub, warn].filter((part) => part !== undefined).join(" ");
	return `- ${at === null ? "" : `${clockOf(at)} `}${text}${note === "" ? "" : ` (${note})`}`;
}

/** The plain text of one report, for a chat. It holds the same sections as the web page, and no links. */
export function reportText(report: DayReport): string {
	const head = [titleOf(report.date), `From ${windowTime(report.from)} to ${windowTime(report.to)}. Code built this report. No model wrote it.`];
	const sections = SECTIONS.flatMap(([name, title, empty]) => {
		const lines = report.sections[name];
		return ["", `${title} (${lines.length})`, ...(lines.length === 0 ? [empty] : lines.map(lineText))];
	});
	return [...head, "", ...[summaryOf(report), ...failures(report)].filter((line) => line !== ""), ...sections].join("\n");
}
