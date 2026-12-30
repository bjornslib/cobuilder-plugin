// The conversation tab, read-only: the Durable conversations of the host, the entries of the chosen one in order, a filter by kind, and a link for each entry.
// A team lead conversation shows its own session or its orchestrator entries.
import { entryRow } from "./conversation_entry_row.js";
import { checkLines } from "./lead_row.js";
import { element } from "./page_dom.js";

const DECISION_KINDS = ["gate", "authorization", "attention"];
/** The kinds that a conversation can hold, by the kind of the conversation. */
const KINDS_OF = {
	orchestrator: ["input", "assistant", "tool-call", "tool-result", ...DECISION_KINDS],
	"team-lead": ["message", "report", "stop", ...DECISION_KINDS],
};
const ENTRY_KINDS = [...new Set(Object.values(KINDS_OF).flat())];
const OWN_KINDS = ["input", "assistant", "tool-call", "tool-result"];
const SOURCES = [["own", "Own session"], ["orchestrator", "Orchestrator entries"]];

/** The lines above or in place of the entries: what the host left out, why it read nothing, or that there is nothing. */
function linesOf({ note, error }, entries) {
	if (error !== undefined) return [element("p", "error-line", "The session file could not be read."), element("p", "meta", error)];
	const first = note === undefined ? [] : [element("p", "meta", note)];
	return entries.length === 0 ? [...first, element("p", "meta", "No entries to show.")] : first;
}

/**
 * Mount the tab. `load(path)` resolves the parsed JSON of a GET on the host, or null when it failed.
 * `checkOf(id)` gives the check of the job of a team lead conversation, or undefined.
 * `show(target)` opens the tab: it lists the conversations, chooses `target.conv` (the one that it chose before, or the first), and marks the entry `target.entry`.
 * `target.src` is the source of a team lead conversation, "own" (the first choice) or "orchestrator".
 * `refresh()` shows what the chosen conversation got or changed since the last read.
 */
export function mountConversationPane({ load, checkOf = () => undefined }) {
	const view = document.getElementById("conv-view");
	const list = document.getElementById("conv-list");
	const kinds = document.getElementById("conv-kinds");
	const entriesBox = document.getElementById("conv-entries");
	const sources = document.getElementById("conv-source");
	const checkBox = document.getElementById("conv-check");
	let conversations = [];
	let chosen;
	let shown = [];
	/** The note and the error of the newest answer. */
	let answer = {};
	let source = "own";
	let filter = "all";
	let marked;
	/** Each choice of a conversation starts a new read. A read that comes back after another choice is dropped. */
	let reads = 0;

	const kindButtons = ["all", ...ENTRY_KINDS].map((kind) => {
		const button = element("button", "", kind);
		button.type = "button";
		button.dataset.kind = kind;
		button.addEventListener("click", () => {
			filter = kind;
			drawKinds();
			drawEntries();
		});
		return button;
	});
	kinds.replaceChildren(...kindButtons);

	const sourceButtons = SOURCES.map(([name, label]) => {
		const button = element("button", "", label);
		button.type = "button";
		button.dataset.source = name;
		button.addEventListener("click", () => {
			if (name === source) return;
			filter = "all";
			choose(chosen, undefined, name);
		});
		return button;
	});
	sources.replaceChildren(...sourceButtons);

	const kindOfChosen = () => conversations.find((conversation) => conversation.id === chosen)?.kind;
	const ownShown = () => source === "own" && kindOfChosen() === "team-lead";

	/** Only the kinds of the chosen conversation have a button. A filter that it cannot hold ends. */
	function drawKinds() {
		sources.hidden = kindOfChosen() !== "team-lead";
		for (const button of sourceButtons) button.setAttribute("aria-pressed", String(button.dataset.source === source));
		const held = ["all", ...(ownShown() ? OWN_KINDS : (KINDS_OF[kindOfChosen()] ?? ENTRY_KINDS))];
		if (!held.includes(filter)) filter = "all";
		for (const button of kindButtons) {
			button.hidden = !held.includes(button.dataset.kind);
			button.setAttribute("aria-pressed", String(button.dataset.kind === filter));
		}
	}

	function conversationRow(conversation) {
		const row = element("button", "conv-item");
		row.type = "button";
		row.dataset.conv = conversation.id;
		if (conversation.id === chosen) row.setAttribute("aria-current", "true");
		row.append(element("div", "", conversation.title), element("div", "meta", `${conversation.kind} · ${conversation.id}`));
		row.addEventListener("click", () => choose(conversation.id));
		return row;
	}

	function drawList() {
		list.replaceChildren(...(conversations.length === 0 ? [element("p", "meta", "The store holds no conversation.")] : conversations.map(conversationRow)));
	}

	const drawCheck = () => checkBox.replaceChildren(...checkLines(checkOf(chosen)));

	function drawEntries() {
		const view = { conv: chosen, filter, marked, own: ownShown() };
		entriesBox.replaceChildren(...linesOf(answer, shown), ...shown.map((entry) => entryRow(entry, view)));
	}

	const lastNumber = () => shown.at(-1)?.n ?? 0;

	/** The answer of the host for the entries after `after`, or null when it gave none. */
	async function entriesAfter(id, after) {
		const src = ownShown() ? "src=own&" : "";
		const body = await load(`/api/conversation/${encodeURIComponent(id)}?${src}after=${after}`);
		return body === null || body === undefined ? null : { entries: body.entries ?? [], note: body.note, error: body.error };
	}

	async function choose(id, entry, src = "own") {
		chosen = id;
		source = src;
		marked = entry;
		shown = [];
		answer = {};
		const read = ++reads;
		drawKinds();
		drawList();
		drawCheck();
		if (ownShown()) entriesBox.replaceChildren(element("div", "skeleton"), element("div", "skeleton"), element("div", "skeleton"));
		else drawEntries();
		const found = await entriesAfter(id, 0);
		if (read !== reads) return;
		if (found === null) {
			entriesBox.replaceChildren(element("p", "error-line", "The entries did not load."));
			return;
		}
		({ entries: shown, ...answer } = found);
		drawEntries();
		entriesBox.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: "center" });
	}

	/** Draw again after a poll. A list that stood at its end stays at its end. */
	function redraw() {
		const atEnd = entriesBox.scrollHeight - entriesBox.scrollTop - entriesBox.clientHeight < 2;
		drawEntries();
		if (atEnd) entriesBox.scrollTop = entriesBox.scrollHeight;
	}

	drawKinds();

	return {
		async show(target = {}) {
			view.hidden = false;
			const found = await load("/api/conversations");
			if (found === null || found === undefined) {
				list.replaceChildren(element("p", "error-line", "The conversations did not load."));
				return;
			}
			conversations = found;
			const wanted = conversations.find((conversation) => conversation.id === (target.conv ?? chosen)) ?? conversations[0];
			if (wanted === undefined) {
				chosen = undefined;
				shown = [];
				answer = {};
				drawKinds();
				drawList();
				drawEntries();
				return;
			}
			const named = wanted.id === target.conv;
			const kept = wanted.id === chosen ? source : undefined;
			await choose(wanted.id, named ? target.entry : undefined, (named ? target.src : undefined) ?? kept);
		},
		async refresh() {
			if (chosen === undefined) return;
			drawCheck();
			const [read, id] = [reads, chosen];
			// A lead conversation changes in place too: a reading ends, a held item closes, or a session file is rewritten. So it is read whole.
			const whole = kindOfChosen() === "team-lead";
			const found = await entriesAfter(id, whole ? 0 : lastNumber());
			if (read !== reads || found === null) return;
			const { entries, ...rest } = found;
			const next = whole ? entries : [...shown, ...entries.filter((entry) => entry.n > lastNumber())];
			if (JSON.stringify([next, rest]) === JSON.stringify([shown, answer])) return;
			[shown, answer] = [next, rest];
			redraw();
		},
	};
}
