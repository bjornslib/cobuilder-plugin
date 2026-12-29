// The "Start from a team file…" button and its dialog. The page sends the text of the picked file to POST /api/team-file, and shows the reason of a refused file.
// Each text of the host and the file name go in as text, never as HTML.
import { element } from "./page_dom.js";

const LABEL = "Start from a team file…";
const HOLDS = "Nothing started. A team file holds a name, a description, a goal, a repo, secret names, and a team lead model.";

/** `send` posts the text of a file and resolves { status, body }, or null when the host did not answer. `canSend` is false while the host is down. */
export function mountTeamFileDialog({ send, canSend }) {
	const byId = (id) => document.getElementById(id);
	const button = byId("team-file");
	const input = byId("team-file-input");
	const dialog = byId("team-file-dialog");
	const title = byId("team-file-title");
	const body = byId("team-file-body");
	let reading = false;

	function update() {
		button.textContent = reading ? "Reading the file" : LABEL;
		button.disabled = reading || !canSend();
	}

	/** A loaded file has no card yet, so the dialog says that nothing started. */
	function loaded() {
		const note = element("p", "", "The file has no fault. Nothing started.");
		note.setAttribute("role", "status");
		return [note];
	}

	function refused(reason) {
		const fault = element("div", "error");
		fault.setAttribute("role", "alert");
		fault.append(element("b", "", "The file did not load."), reason);
		const again = element("button", "primary", "Choose another file");
		again.addEventListener("click", () => input.click());
		return [fault, element("p", "", HOLDS), again];
	}

	function show(name, parts) {
		title.textContent = `Team file: ${name}`;
		body.replaceChildren(...parts);
		if (!dialog.hasAttribute("open")) dialog.showModal();
		title.focus();
	}

	async function read(file) {
		reading = true;
		update();
		const answer = await send(await file.text());
		reading = false;
		update();
		// A refused token shows the page gate, which stands instead of this dialog.
		if (answer?.status === 401) return;
		if (answer?.status === 200) show(file.name, loaded());
		else show(file.name, refused(answer?.body.error ?? "The host did not answer."));
	}

	button.addEventListener("click", () => input.click());
	input.addEventListener("change", () => {
		const file = input.files?.[0];
		// The same file can be picked again after a fix.
		input.value = "";
		if (file !== undefined) read(file);
	});
	byId("team-file-close").addEventListener("click", () => dialog.close());
	dialog.addEventListener("close", () => button.focus());

	return {
		update,
		close() {
			if (dialog.hasAttribute("open")) dialog.close();
		},
	};
}
