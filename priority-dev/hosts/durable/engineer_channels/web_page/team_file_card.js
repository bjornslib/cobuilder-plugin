// The bodies of the team file dialog: the card of a job, its faults, and the line of a started job. Every text goes in as text, never as HTML.
import { element } from "./page_dom.js";

const HOLDS = "Nothing started. A team file holds a name, a description, a goal, a repo, secret names, and a team lead model.";
const MODEL_NOTE = { "team file": "For this team lead. It wins over your Settings.", config: "For this team lead, from your Settings.", host: "For this team lead, as the host is set." };

/** The rows of "This job gets": the name, the value, a note, and the class of the value. */
function grants({ repo, token, secrets, model, modelFrom }) {
	return [
		...(repo === null ? [] : [["Repo", repo, "A working copy on a new branch."]]),
		...(token === null ? [] : [["GitHub token", token, "Your token. It reaches every repo that the token allows, not only this one.", "token"]]),
		...secrets.map((name) => ["Secret", name, "From your vault. The value never shows here."]),
		...(model === null && repo === null && secrets.length === 0 ? [] : [["Model", model ?? "the model of the host", MODEL_NOTE[modelFrom]]]),
	];
}

function grantRow([what, value, note, kind = ""]) {
	const row = element("li");
	const held = element("span", kind, value);
	held.append(element("small", "", note));
	row.append(element("span", "what", what), held);
	return row;
}

/** A primary button with the line beside it. */
function go(button, note = "") {
	const row = element("div", "go");
	row.append(button, ...(note === "" ? [] : [element("span", "meta", note)]));
	return row;
}

export function primary(label, press) {
	const button = element("button", "primary", label);
	button.type = "button";
	button.addEventListener("click", press);
	return button;
}

/** The card of a good file. `start` presses Start this job with that button. */
export function cardBody(card, fileName, start) {
	const rows = grants(card);
	const list = rows.length === 0 ? element("p", "meta", "Nothing besides the goal.") : element("ul", "grants");
	list.append(...rows.map(grantRow));
	const button = primary("Start this job", () => start(button));
	return [
		element("p", "", card.description),
		element("h2", "", "This job gets"),
		list,
		element("h2", "", "Goal, whole, as the file holds it"),
		element("div", "job-goal", card.goal),
		element("div", "hash", `File ${fileName}, version 1. Hash ${card.hash}`),
		go(button, "Nothing starts until you press it."),
	];
}

function alert(title, reason) {
	const fault = element("div", "error");
	fault.setAttribute("role", "alert");
	fault.append(element("b", "", title), reason);
	return fault;
}

/** The fault of a file that did not load. */
export function loadFault(reason, pickAgain) {
	return [alert("The file did not load.", reason), element("p", "", HOLDS), go(primary("Choose another file", pickAgain))];
}

/** The fault of a start that the host refused. The hash of the card is spent, so the person loads the file again. */
export function startFault(reason, pickAgain) {
	return [alert("The job did not start.", reason), element("p", "", "Load the file again and read the new card."), go(primary("Choose the file again", pickAgain))];
}

/** A start with no answer: the job can run, so the page offers no second start. */
export function startUnknown() {
	return [alert("The host did not answer.", "Check the team leads before you press again.")];
}

export function startedBody(id, show) {
	const note = element("p", "done", `Job started. The team lead ${id} is working.`);
	note.setAttribute("role", "status");
	return [note, go(primary(`Show ${id}`, show))];
}
