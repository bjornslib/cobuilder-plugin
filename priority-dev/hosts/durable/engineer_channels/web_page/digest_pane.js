// The top pane, "Since you last looked": the summary, and the attention items of the selected team lead (interaction design 6.4, 6.6, 3.3).
import { clock, element, fitRows } from "./page_dom.js";
import { orderItems } from "./page_rules.js";

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

/** How the reading of the newest stop of a lead stands, as the end of its summary line. */
const readingNote = (reading) => {
	if (reading === undefined) return "";
	if (reading.state === "not read") return ` · stop not read: ${reading.cause}`;
	return reading.state === "read" ? " · stop read" : " · reading the stop";
};

/** An item with no team lead is a held board post. */
const isBoardPost = (item) => item.childId === undefined;

/** A model wrote the item text, and the answer is an input of the engineer. So no `secret:` or `repo:` word of it may grant. */
const inert = (text) => String(text).replace(/(secret|repo):/g, "$1 :");

/** The text that an answer to an item sends to the orchestrator. It names the item and its steer or board post. */
const answerText = (item, text) => `About attention item #${item.number} (the ${isBoardPost(item) ? "board post" : "steer"} "${inert(item.text)}"): ${text}`;

/**
 * Mount the digest. `post(body)` sends one answer and resolves true when the host took it, `press(actionHash, decision)` presses Allow or Deny on
 * an item and resolves with the outcome of the host or null, `canSend()` is false while the host is down, and `onSent()` reloads the state.
 * An open Answer box keeps its text and its request id until the host takes the answer. A stale Allow keeps its item with a Dismiss (spec 7.2).
 */
export function mountDigestPane({ post, press, canSend, onSent }) {
	const title = document.getElementById("digest-title");
	const lastVisit = document.getElementById("last-visit");
	const span = document.getElementById("summary-span");
	const summary = document.getElementById("summary-text");
	const list = document.getElementById("items");
	const boxes = new Map();
	/** The press state of an item: "pressing", "stale" (the Reading changed), or "failed" (the host did not answer). */
	const presses = new Map();
	let shown = "";
	let last;

	function answerBox(item, box) {
		const field = element("textarea");
		field.rows = 1;
		field.placeholder = "Answer the orchestrator";
		field.value = box.text;
		field.dataset.hash = item.actionHash;
		const send = element("button", "", box.status === "sending" ? "Sending…" : "Send");
		const sync = () => {
			box.text = field.value;
			fitRows(field);
			send.disabled = field.value.trim() === "" || box.status === "sending" || !canSend();
		};
		field.addEventListener("input", sync);
		field.addEventListener("keydown", (event) => {
			if (event.key === "Escape") {
				boxes.delete(item.actionHash);
				draw(last, true);
			} else if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
				event.preventDefault();
				send.click();
			}
		});
		send.addEventListener("click", () => answer(item, box));
		sync();
		const row = element("div", "answer");
		row.append(field, send);
		return box.status === "failed" ? [row, element("div", "error-line", "Not sent. Try again.")] : [row];
	}

	async function answer(item, box) {
		if (box.text.trim() === "" || !canSend()) return;
		box.requestId ??= crypto.randomUUID();
		box.status = "sending";
		draw(last, true);
		const ok = await post({ text: answerText(item, box.text.trim()), requestId: box.requestId, childId: item.childId });
		if (ok) {
			boxes.delete(item.actionHash);
			await onSent();
		} else box.status = "failed";
		draw(last, true);
	}

	async function pressOn(item, decision) {
		const hash = item.actionHash;
		const was = presses.get(hash);
		if (!canSend() || was === "pressing") return;
		presses.set(hash, "pressing");
		draw(last, true);
		const outcome = await press(hash, decision);
		if (outcome === null || outcome === "error") presses.set(hash, was === "stale" ? "stale" : "failed");
		else if (outcome === "stale") presses.set(hash, "stale");
		else {
			presses.delete(hash);
			await onSent();
		}
		draw(last, true);
	}

	/** A press button: `data-press` is "allow", "deny", or "dismiss". Dismiss denies the item. */
	function pressButton(item, kind, label) {
		const button = element("button", "", label);
		button.dataset.press = kind;
		button.disabled = !canSend() || presses.get(item.actionHash) === "pressing";
		button.addEventListener("click", () => pressOn(item, kind === "allow" ? "allow" : "deny"));
		return button;
	}

	function itemCard(item) {
		const box = boxes.get(item.actionHash);
		const card = element("div", `item${item.verdict === "DENY" ? " deny" : ""}${box === undefined ? "" : " open"}`);
		const kind = element("span", "kind", `${item.verdict} · steer gate · #${item.number}`);
		kind.append(element("span", "chip", item.level));
		const head = element("div", "head");
		head.append(kind, element("span", "meta", clock(item.time)));
		card.append(head, element("div", isBoardPost(item) ? "board-post" : "", `The orchestrator wants to ${isBoardPost(item) ? "post on the board" : "steer"}: "${item.text}"`), element("div", "meta", item.reason));
		if (box !== undefined) {
			card.append(...answerBox(item, box));
			return card;
		}
		const open = element("button", "", "Answer…");
		open.disabled = !canSend();
		open.addEventListener("click", () => {
			boxes.set(item.actionHash, { text: "", status: "idle" });
			draw(last, true);
			list.querySelector(`textarea[data-hash="${item.actionHash}"]`)?.focus();
		});
		const acts = element("div", "acts");
		const state = presses.get(item.actionHash);
		if (state === "stale") acts.append(open, pressButton(item, "dismiss", "Dismiss"));
		else acts.append(open, pressButton(item, "allow", "Allow"), pressButton(item, "deny", "Deny"));
		card.append(acts);
		if (state === "stale") card.append(element("div", "meta", "The Reading changed, so nothing was sent."));
		if (state === "failed") card.append(element("div", "error-line", "Not sent. Try again."));
		return card;
	}

	function draw(view, force = false) {
		last = view;
		const items = orderItems(view.items);
		const signature = JSON.stringify([view.lead?.id, items, [...boxes].map(([hash, box]) => [hash, box.status]), [...presses], canSend()]);
		if (signature === shown && !force) return;
		shown = signature;
		const focused = document.activeElement?.dataset?.hash;
		list.replaceChildren(...items.map(itemCard));
		if (focused !== undefined) list.querySelector(`textarea[data-hash="${focused}"]`)?.focus();
	}

	return {
		/** Draw the pane for `lead` (undefined with no team lead), its open items, the last visit, and the time the view opened. */
		render({ lead, items, visitedAt, openedAt }) {
			title.textContent = lead === undefined ? "Since you last looked" : `${lead.id} — since you last looked`;
			lastVisit.textContent = lead === undefined ? "" : visitedAt === null ? "first visit" : `last visit ${clock(visitedAt)}`;
			span.textContent = lead === undefined ? "" : `${visitedAt === null ? "first visit" : clock(visitedAt)} → ${clock(openedAt)} · ${lead.task} · ${lead.status}${readingNote(lead.reading)}`;
			summary.textContent =
				lead === undefined && items.length === 0
					? "No team lead is running. You can still talk to the orchestrator below."
					: items.length === 0
						? "Nothing needs you."
						: `${plural(items.length, "item needs", "items need")} you.`;
			draw({ lead, items });
		},
	};
}
