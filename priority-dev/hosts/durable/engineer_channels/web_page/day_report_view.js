// The Day report tab (interaction design 3 and 4): today and six prior days, and the report of the selected day. Each day is read when the
// tab opens, and today again on "Read again". Nothing here polls.
import { element } from "./page_dom.js";
import { hhmm, reportBody, shortDay } from "./day_report_body.js";

const DAY_COUNT = 7;

const dayKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** Today first, then the six days before it, as local dates. */
function lastDays() {
	const now = new Date();
	return Array.from({ length: DAY_COUNT }, (_, back) => dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back)));
}

function dayNote(index, answer) {
	if (index === 0) return "so far today";
	if (answer === undefined || answer === null) return "";
	if (answer.status === 404 || (answer.status === 200 && !answer.body.sent)) return "not sent";
	return answer.status === 200 ? `sent ${hhmm(answer.body.sent)}` : "";
}

/** The button of one day, with its date and the state of its Telegram send. */
function dayButton(key, onClick) {
	const button = element("button");
	button.type = "button";
	const note = element("span", "meta");
	button.append(element("span", "", shortDay(key)), note);
	button.addEventListener("click", onClick);
	return { key, button, note };
}

/** Mount the view into `#day-list` and `#day-report`. `load(path)` resolves `{ status, body }`, or null when the host did not answer. */
export function mountDayReportView({ load }) {
	const answers = new Map();
	let days = [];
	let selected;

	function drawList() {
		for (const [index, { key, button, note }] of days.entries()) {
			note.textContent = dayNote(index, answers.get(key));
			if (key === selected) button.setAttribute("aria-current", "true");
			else button.removeAttribute("aria-current");
		}
	}

	function drawReport() {
		const today = selected === days[0]?.key;
		const readAgain = today ? () => read(selected, true) : undefined;
		const retry = () => {
			answers.delete(selected);
			drawReport();
			read(selected);
		};
		document.getElementById("day-report").replaceChildren(...reportBody(selected, answers.get(selected), { readAgain, retry }));
	}

	async function read(key, keepFocus = false) {
		const answer = await load(`/api/day/${key}`);
		answers.set(key, answer);
		drawList();
		if (key !== selected) return;
		drawReport();
		if (keepFocus) document.getElementById("day-report").querySelector("button")?.focus();
	}

	function choose(key) {
		selected = key;
		drawList();
		drawReport();
	}

	/** Draw the days and read each of them once. What was read before stays on screen until its new answer comes. */
	function show() {
		const keys = lastDays();
		if (keys[0] !== days[0]?.key) {
			days = keys.map((key) => dayButton(key, () => choose(key)));
			document.getElementById("day-list").replaceChildren(...days.map((day) => day.button));
		}
		choose(keys.includes(selected) ? selected : keys[0]);
		for (const key of keys) read(key);
	}

	return { show };
}
