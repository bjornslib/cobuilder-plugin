// The switch "Orchestrator answers for me" in the header. It shows the answerSwitch of GET /api/state: on, off, custom, or error.
const REASONS = {
	custom: "The policy file has no orchestrator-reply rule. Edit the file.",
	error: "The policy file does not load. Each reply asks you.",
};
const NAME = "Orchestrator answers for me";
/** How long the refusal shows. */
const REFUSAL_MS = 4_000;

/**
 * Mount the switch, the element with id "answer-switch". `setAnswers(answers)` asks the host for the change and resolves with the answerSwitch
 * of the host, or null when the host refused it or did not answer. The switch waits disabled for that answer and does not change before it.
 * A refusal keeps the state and shows a note for four seconds in the element "answer-note", when the page has one.
 */
export function mountAnswerSwitch({ setAnswers }) {
	const control = document.getElementById("answer-switch");
	const note = document.getElementById("answer-note");
	let state = "off";
	let waiting = false;
	let noteTimer;

	function draw() {
		const fixed = state === "custom" || state === "error";
		const focused = document.activeElement === control;
		control.hidden = false;
		control.className = `answer-switch ${state}`;
		control.setAttribute("aria-checked", state === "on" ? "true" : "false");
		control.disabled = waiting || fixed;
		control.title = REASONS[state] ?? "";
		if (fixed) control.setAttribute("aria-label", `${NAME}. ${REASONS[state]}`);
		else control.removeAttribute("aria-label");
		if (focused) control.focus();
	}

	function refuse() {
		if (note === null) return;
		note.textContent = "The host refused the change.";
		note.hidden = false;
		clearTimeout(noteTimer);
		noteTimer = setTimeout(() => {
			note.hidden = true;
		}, REFUSAL_MS);
	}

	control.addEventListener("click", async () => {
		if (waiting || state === "custom" || state === "error") return;
		waiting = true;
		draw();
		try {
			const answered = await setAnswers(state !== "on");
			if (answered === null) refuse();
			else state = answered;
		} finally {
			waiting = false;
			draw();
		}
	});

	return {
		/** Draw `answerSwitch`, the state that the page read from the host. */
		render(answerSwitch) {
			state = answerSwitch;
			draw();
		},
	};
}
