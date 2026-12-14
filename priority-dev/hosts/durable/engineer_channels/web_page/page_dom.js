// The DOM pieces that every pane uses. Text always goes in as text, never as HTML.

/** A new element with a class and a text. */
export function element(tag, className = "", text = "") {
	const node = document.createElement(tag);
	if (className !== "") node.className = className;
	if (text !== "") node.textContent = text;
	return node;
}

const TIME = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const DAY = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });

/** A time of the page (P19): 24-hour HH:MM in the browser time zone, with the day before it when it is not today. */
export function clock(ms) {
	if (!ms) return "";
	const at = new Date(ms);
	return at.toDateString() === new Date().toDateString() ? TIME.format(at) : `${DAY.format(at)} ${TIME.format(at)}`;
}

/** Grow a text area with its text, from one row to at most four. */
export function fitRows(area) {
	area.rows = Math.min(4, Math.max(1, area.value.split("\n").length));
}
