// One entry of a conversation as a row of the pane: its kind, its author, how the reading of a stop stands, that a steer was not sent, why it is behind, its time, its link, and its text.
import { clock, element } from "./page_dom.js";
import { readingNote } from "./page_rules.js";

/** The parts of the head of a row that only some entries have, each as a class and a text. */
const marksOf = (entry) => [
	["tool", entry.tool],
	["author", entry.author],
	["name", entry.name],
	["reading", readingNote(entry.reading)],
	["state", entry.state],
	["behind", entry.behind],
];

/** The row of `entry` of the conversation `conv`. `filter` hides the other kinds, and `marked` is the number of the entry of the link. `own` marks an entry of an own session. */
export function entryRow(entry, { conv, filter, marked, own }) {
	const row = element("div", `entry k-${entry.kind}`);
	row.dataset.entry = String(entry.n);
	row.dataset.kind = entry.kind;
	row.hidden = filter !== "all" && entry.kind !== filter;
	if (entry.n === marked) row.setAttribute("aria-current", "true");
	const link = element("a", "", `#${entry.n}`);
	link.setAttribute("href", `#conv=${encodeURIComponent(conv)}${own ? "&src=own" : ""}&entry=${entry.n}`);
	const head = element("div", "head");
	const marks = marksOf(entry).filter(([, text]) => text !== undefined && text !== "");
	head.append(element("span", "kind", entry.kind), ...marks.map(([className, text]) => element("span", className, text)), element("span", "meta", clock(entry.time)), link);
	row.append(head, element("div", "text", entry.text));
	return row;
}
