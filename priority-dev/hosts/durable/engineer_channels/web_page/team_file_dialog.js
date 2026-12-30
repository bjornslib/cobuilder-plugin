// The "Start from a team file…" button and its dialog. The page sends the text of the picked file to POST /api/team-file and shows the card of the job,
// and "Start this job" sends the text with the hash of that card to POST /api/team-file/confirm.
import { cardBody, loadFault, startedBody, startFault, startUnknown } from "./team_file_card.js";

const LABEL = "Start from a team file…";
const NO_ANSWER = "The host did not answer.";

/**
 * `send` posts the text of a file and `start` posts { text, hash }; both resolve { status, body }, or null when the host did not answer.
 * `show` opens the team lead of an id. `canSend` is false while the host is down.
 */
export function mountTeamFileDialog({ send, start, show, canSend }) {
	const byId = (id) => document.getElementById(id);
	const button = byId("team-file");
	const input = byId("team-file-input");
	const dialog = byId("team-file-dialog");
	const title = byId("team-file-title");
	const body = byId("team-file-body");
	const closer = byId("team-file-close");
	let reading = false;
	let starting = false;

	function update() {
		button.textContent = reading ? "Reading the file" : LABEL;
		button.disabled = reading || !canSend();
	}

	const pickAgain = () => input.click();
	const close = () => {
		if (dialog.hasAttribute("open")) dialog.close();
	};

	/** The dialog shows these parts, and the focus goes to its title, never to Start this job. */
	function showParts(name, parts) {
		title.textContent = `Team file: ${name}`;
		body.replaceChildren(...parts);
		if (!dialog.hasAttribute("open")) dialog.showModal();
		title.focus();
	}

	/** The body after the answer of a start. */
	function afterStart(answer) {
		if (answer === null) return startUnknown();
		if (answer.status !== 200) return startFault(answer.body.error, pickAgain);
		const { childId } = answer.body;
		return startedBody(childId, () => {
			close();
			show(childId);
		});
	}

	/** One press for each card: the button is inert, and Close does nothing, until the host answers. */
	async function confirm(pressed, request, name) {
		if (!canSend()) return;
		starting = true;
		pressed.disabled = true;
		pressed.textContent = "Starting…";
		closer.disabled = true;
		const answer = await start(request);
		starting = false;
		closer.disabled = false;
		// A refused token shows the page gate, which stands instead of this dialog.
		if (answer?.status === 401) return close();
		showParts(name, afterStart(answer));
	}

	async function read(file) {
		reading = true;
		update();
		const text = await file.text();
		const answer = await send(text);
		reading = false;
		update();
		if (answer?.status === 401) return;
		if (answer?.status !== 200) return showParts(file.name, loadFault(answer?.body.error ?? NO_ANSWER, pickAgain));
		const { card } = answer.body;
		showParts(card.name, cardBody(card, file.name, (pressed) => confirm(pressed, { text, hash: card.hash }, card.name)));
	}

	button.addEventListener("click", pickAgain);
	input.addEventListener("change", () => {
		const file = input.files?.[0];
		// The same file can be picked again after a fix.
		input.value = "";
		if (file !== undefined && !starting) read(file);
	});
	closer.addEventListener("click", close);
	dialog.addEventListener("cancel", (event) => {
		if (starting) event.preventDefault();
	});
	dialog.addEventListener("close", () => button.focus());

	return { update, close };
}
