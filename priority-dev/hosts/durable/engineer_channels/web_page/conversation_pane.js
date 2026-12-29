// The conversation tab, read-only: the Durable conversations of the host, the entries of the chosen one in order, a filter by kind, and a link for each entry.
import { entryRow } from "./conversation_entry_row.js";
import { element } from "./page_dom.js";

const DECISION_KINDS = ["gate", "authorization", "attention"];
/** The kinds that a conversation can hold, by the kind of the conversation. */
const KINDS_OF = {
	orchestrator: ["input", "assistant", "tool-call", "tool-result", ...DECISION_KINDS],
	"team-lead": ["message", "report", "stop", ...DECISION_KINDS],
};
const ENTRY_KINDS = [...new Set(Object.values(KINDS_OF).flat())];

/**
 * Mount the tab. `load(path)` resolves the parsed JSON of a GET on the host, or null when it failed.
 * `show(target)` opens the tab: it lists the conversations, chooses `target.conv` (the one that it chose before, or the first), and marks the entry `target.entry`.
 * `refresh()` shows what the chosen conversation got or changed since the last read.
 */
export function mountConversationPane({ load }) {
	const view = document.getElementById("conv-view");
	const list = document.getElementById("conv-list");
	const kinds = document.getElementById("conv-kinds");
	const entriesBox = document.getElementById("conv-entries");
	let conversations = [];
	let chosen;
	let shown = [];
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

	const kindOfChosen = () => conversations.find((conversation) => conversation.id === chosen)?.kind;

	/** Only the kinds of the chosen conversation have a button. A filter that it cannot hold ends. */
	function drawKinds() {
		const held = ["all", ...(KINDS_OF[kindOfChosen()] ?? ENTRY_KINDS)];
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

	function drawEntries() {
		const view = { conv: chosen, filter, marked };
		entriesBox.replaceChildren(...(shown.length === 0 ? [element("p", "meta", "No entries to show.")] : shown.map((entry) => entryRow(entry, view))));
	}

	const lastNumber = () => shown.at(-1)?.n ?? 0;

	async function entriesAfter(id, after) {
		const body = await load(`/api/conversation/${encodeURIComponent(id)}?after=${after}`);
		return body === null || body === undefined ? null : (body.entries ?? []);
	}

	async function choose(id, entry) {
		chosen = id;
		marked = entry;
		shown = [];
		const read = ++reads;
		drawKinds();
		drawList();
		drawEntries();
		const found = await entriesAfter(id, 0);
		if (read !== reads) return;
		if (found === null) {
			entriesBox.replaceChildren(element("p", "error-line", "The entries did not load."));
			return;
		}
		shown = found;
		drawEntries();
		entriesBox.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: "center" });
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
				drawList();
				drawEntries();
				return;
			}
			await choose(wanted.id, wanted.id === target.conv ? target.entry : undefined);
		},
		async refresh() {
			if (chosen === undefined) return;
			const [read, id] = [reads, chosen];
			// A lead conversation changes in place too: a reading ends, or a held item closes. So it is read whole.
			const whole = kindOfChosen() === "team-lead";
			const found = await entriesAfter(id, whole ? 0 : lastNumber());
			if (read !== reads || found === null) return;
			const next = whole ? found : [...shown, ...found.filter((entry) => entry.n > lastNumber())];
			if (JSON.stringify(next) === JSON.stringify(shown)) return;
			shown = next;
			drawEntries();
		},
	};
}
