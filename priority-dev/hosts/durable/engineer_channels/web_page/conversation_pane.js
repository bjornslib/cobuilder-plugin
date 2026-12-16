// The conversation tab, read-only: the Durable conversations of the host, the entries of the chosen one in order, a filter by kind, and a link for each entry.
import { clock, element } from "./page_dom.js";

const ENTRY_KINDS = ["input", "assistant", "tool-call", "tool-result", "gate", "authorization", "attention"];

/**
 * Mount the tab. `load(path)` resolves the parsed JSON of a GET on the host, or null when it failed.
 * `show(target)` opens the tab: it lists the conversations, chooses `target.conv` (the one that it chose before, or the first), and marks the entry `target.entry`.
 * `refresh()` adds the entries that the chosen conversation got since the last read.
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

	function drawKinds() {
		for (const button of kindButtons) button.setAttribute("aria-pressed", String(button.dataset.kind === filter));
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

	function entryRow(entry) {
		const row = element("div", `entry k-${entry.kind}`);
		row.dataset.entry = String(entry.n);
		row.dataset.kind = entry.kind;
		row.hidden = filter !== "all" && entry.kind !== filter;
		if (entry.n === marked) row.setAttribute("aria-current", "true");
		const link = element("a", "", `#${entry.n}`);
		link.setAttribute("href", `#conv=${encodeURIComponent(chosen)}&entry=${entry.n}`);
		const head = element("div", "head");
		head.append(element("span", "kind", entry.kind), ...(entry.tool === undefined ? [] : [element("span", "tool", entry.tool)]), element("span", "meta", clock(entry.time)), link);
		row.append(head, element("div", "text", entry.text));
		return row;
	}

	function drawEntries() {
		entriesBox.replaceChildren(...(shown.length === 0 ? [element("p", "meta", "No entries to show.")] : shown.map(entryRow)));
	}

	async function entriesAfter(id, after) {
		const body = await load(`/api/conversation/${encodeURIComponent(id)}?after=${after}`);
		return body === null || body === undefined ? null : (body.entries ?? []);
	}

	async function choose(id, entry) {
		chosen = id;
		marked = entry;
		shown = [];
		const read = ++reads;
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
			const found = await entriesAfter(id, shown.at(-1)?.n ?? 0);
			if (read !== reads || found === null) return;
			const last = shown.at(-1)?.n ?? 0;
			const added = found.filter((entry) => entry.n > last);
			if (added.length === 0) return;
			shown = [...shown, ...added];
			drawEntries();
		},
	};
}
