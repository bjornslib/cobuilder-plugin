// One row of the team lead list (interaction design, TeamLeadRow): name, open items, state with age, one line, context, and cost.
import { clock, element } from "./page_dom.js";

const STATE_CLASS = { working: "work", stopped: "stopped", "provider failed": "lost", done: "done", "lost link": "lost", unknown: "unknown" };

function contextFact(percent) {
	if (percent === null || percent === undefined) return element("span", "", "context unknown");
	const fact = element("span");
	const meter = element("meter", "meter");
	meter.setAttribute("max", "100");
	meter.setAttribute("value", String(percent));
	meter.setAttribute("aria-hidden", "true");
	fact.append(meter, element("span", "", `context ${Math.round(percent)}%`));
	return fact;
}

const CHECK_CLASS = { met: "met", "not met": "notmet" };

/** The check line of a job with a `Check:` line, and "Test files changed" when the team lead changed a test or script file. Empty for a job with no check. */
export function checkLines(check) {
	if (check === undefined) return [];
	const line = element("span", `check ${CHECK_CLASS[check.state] ?? "idle"}`, `Check: ${check.state}`);
	return check.changed.length === 0 ? [line] : [line, element("span", "check notmet", "Test files changed")];
}

/** A null figure is unknown, never 0. */
export function leadRow(lead, selected, select) {
	const row = element("button", `lead row${selected ? " sel" : ""}`);
	row.setAttribute("role", "listitem");
	if (selected) row.setAttribute("aria-current", "true");
	const top = element("span", "t");
	const title = element("span");
	title.append(element("span", "", lead.id), element("span", "g", ` · ${lead.owner ?? "chief"}`));
	top.append(title);
	if (lead.openItems > 0) top.append(element("span", "badge needs", `${lead.openItems} need you`));
	const age = lead.since ? ` since ${clock(lead.since)}` : "";
	const line = lead.line ?? (lead.lastStopAt ? "" : "No stop was read yet.");
	const facts = element("span", "facts");
	facts.append(contextFact(lead.contextPercent), element("span", "", typeof lead.cost === "number" ? `$${lead.cost.toFixed(2)}` : "cost unknown"));
	row.append(top, element("span", `state ${STATE_CLASS[lead.status] ?? "unknown"}`, `${lead.status}${age}`), element("span", "line", line), facts, ...checkLines(lead.check));
	row.addEventListener("click", () => select(lead.id));
	return row;
}
