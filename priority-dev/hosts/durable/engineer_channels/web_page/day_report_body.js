// The report of one day, drawn from the answer of `GET /api/day/<date>` (mockups/day-report.html). Every text of a record goes in as text.
import { clock, element } from "./page_dom.js";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The date at local noon, so a change of the clock never moves the day. */
const dateOf = (key) => new Date(`${key}T12:00:00`);
const weekday = (date) => WEEKDAYS[date.getDay()];
export const hhmm = (ms) => `${String(new Date(ms).getHours()).padStart(2, "0")}:${String(new Date(ms).getMinutes()).padStart(2, "0")}`;

/** A day as a button names it, such as "Sat 26 Dec". */
export function shortDay(key) {
	const date = dateOf(key);
	return `${weekday(date).slice(0, 3)} ${date.getDate()} ${MONTHS[date.getMonth()].slice(0, 3)}`;
}

/** The sections in the order of the page: the title and the words of an empty section. */
const SECTIONS = [
	["needsYou", "Waits for you", "Nothing waited for you."],
	["sentWithoutYou", "Sent without you", "Nothing went without you."],
	["heldBack", "Held back", "Nothing was held back."],
	["reportedDone", "Reported done, not checked", "No job reported done."],
	["yourDecisions", "Your decisions", "You decided nothing."],
	["stillOpen", "Still open", "No job is open."],
	["ran", "What ran", "No team lead ran."],
];

const some = (count, one, many) => (count === 0 ? [] : [count === 1 ? one : many.replace("#", String(count))]);

function summaryOf({ sections, tone }) {
	if (tone === "quiet") return "A quiet day. All sources were read.";
	return [
		...some(sections.needsYou.length, "1 item waits for you.", "# items wait for you."),
		...some(sections.sentWithoutYou.length, "1 steer went without you.", "# steers went without you."),
		...some(sections.heldBack.length, "1 was held back.", "# were held back."),
		...some(sections.reportedDone.length, "1 job reports done.", "# jobs report done."),
		...some(sections.yourDecisions.length, "You decided 1 item.", "You decided # items."),
	].join(" ");
}

const teamLead = (childId) => encodeURIComponent(childId);

/** The words and the target of the link to the record of one line. */
const LINKS = {
	item: ({ childId, number }) => [number === undefined ? "item" : `item #${number}`, childId === undefined ? "#work" : `#tl=${teamLead(childId)}`],
	steer: ({ childId }) => ["steer", `#conv=${teamLead(childId)}`],
	stop: ({ childId }) => ["last stop", `#conv=${teamLead(childId)}`],
	session: ({ childId }) => ["session", `#conv=${teamLead(childId)}&src=own`],
	post: () => ["board post", "#board"],
};

function lineRow({ at, text, link, sub, warn }) {
	const row = element("li");
	row.append(element("span", "meta", at === null ? "" : clock(at)), element("span", "", text));
	if (link !== undefined) {
		const [words, href] = LINKS[link.kind](link);
		const anchor = element("a", "rec", words);
		anchor.setAttribute("href", href);
		row.append(anchor);
	}
	if (sub !== undefined || warn !== undefined) {
		const note = element("span", "sub", sub ?? "");
		if (warn !== undefined) note.append(" ", element("span", "warn", warn));
		row.append(note);
	}
	return row;
}

function sectionOf(lines, title, empty) {
	const section = element("section");
	section.append(element("h2", "", `${title} (${lines.length})`));
	if (lines.length === 0) section.append(element("p", "none", empty));
	else {
		const list = element("ul", "lines");
		list.append(...lines.map(lineRow));
		section.append(list);
	}
	return section;
}

function failures(unread) {
	const box = element("div", "fail");
	box.setAttribute("role", "alert");
	const list = element("ul");
	list.append(...unread.map(({ source, cause }) => element("li", "", `${source}: ${cause}`)));
	const head = `${unread.length} ${unread.length === 1 ? "source" : "sources"} could not be read.`;
	box.append(element("b", "", head), " This report is not complete.", list);
	return box;
}

const actionButton = (text, onClick) => {
	const button = element("button", "", text);
	button.type = "button";
	button.addEventListener("click", onClick);
	return button;
};

function titleOf(key) {
	const date = dateOf(key);
	return element("h1", "", `${weekday(date)} ${date.getDate()} ${MONTHS[date.getMonth()]}`);
}

/** The title, the window of the report, and its Telegram state. Only today has "Read again". */
function head(date, { report, sent }, readAgain) {
	const top = element("div", "top");
	const words = element("div");
	const from = `From ${weekday(new Date(report.from))} ${hhmm(report.from)}`;
	const to = readAgain === undefined ? `${weekday(new Date(report.to))} ${hhmm(report.to)}` : `now, ${hhmm(report.to)}`;
	const state = sent ? `Sent to Telegram at ${hhmm(sent)}.` : "Not sent to Telegram yet.";
	words.append(titleOf(date), element("div", "meta", `${from} to ${to}. Code built this report. No model wrote it.`), element("div", "meta", state));
	top.append(words);
	if (readAgain !== undefined) top.append(actionButton("Read again", readAgain));
	return top;
}

/** The nodes of the report view for one day: loading, not loaded, no report, or the report. */
export function reportBody(date, answer, { readAgain, retry }) {
	if (answer === undefined) return [titleOf(date), element("div", "skeleton"), element("div", "skeleton")];
	if (answer?.status === 404) return [titleOf(date), element("p", "none", "No report for this day.")];
	if (answer?.status !== 200) return [titleOf(date), element("p", "error-line", "The report did not load."), actionButton("Retry", retry)];
	const { report } = answer.body;
	const summary = summaryOf(report);
	return [
		head(date, answer.body, readAgain),
		...(report.unread.length > 0 ? [failures(report.unread)] : []),
		...(summary === "" ? [] : [element("div", "summary", summary)]),
		...SECTIONS.map(([name, title, empty]) => sectionOf(report.sections[name], title, empty)),
	];
}
