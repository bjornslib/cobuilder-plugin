// The chat pane: the orchestrator conversation and the field that writes to the orchestrator (interaction design 5.5, 6.7, P12, P13, 7.4).
import { clock, element, fitRows } from "./page_dom.js";
import { createOutbox } from "./page_rules.js";

const STICK_PX = 24;
const ROW_CAP = 200;
const BUBBLE_CLASS = { engineer: "m me", "team-lead": "m tl", host: "m tl" };

function bubble(className, who, text) {
	const node = element("div", className);
	node.append(element("div", "who", who), document.createTextNode(text));
	return node;
}

/**
 * Mount the chat. `post(body)` sends one answer and resolves true when the host took it. `canSend()` is false while the host is down.
 * `onSent()` reloads the state, so a confirmed message shows from the host before its outbox bubble leaves.
 */
export function mountChatPane({ post, canSend, onSent }) {
	const list = document.getElementById("messages");
	const pill = document.getElementById("chat-new-pill");
	const form = document.getElementById("chat-form");
	const input = document.getElementById("chat-input");
	const sendButton = document.getElementById("chat-send");
	const outbox = createOutbox(() => crypto.randomUUID());
	const drafts = new Map();
	let selected;
	let shown = { signature: "", count: 0 };
	let unseen = 0;
	let last = { messages: [] };

	const atBottom = () => list.scrollHeight - list.scrollTop - list.clientHeight <= STICK_PX;
	const showPill = () => {
		pill.hidden = unseen === 0;
		pill.textContent = `↓ ${unseen} new`;
	};
	const updateSend = () => {
		sendButton.disabled = input.value.trim() === "" || !canSend();
		sendButton.title = canSend() ? "" : "The host is down";
	};

	function outboxBubble(message) {
		const node = bubble(`m me${message.status === "sending" ? " sending" : ""}`, `you · ${clock(message.sentAt)}`, message.text);
		if (message.status === "sending") node.append(element("div", "meta", "sending…"));
		if (message.status !== "failed") return node;
		const retry = element("button", "", "Retry");
		const discard = element("button", "", "Discard");
		retry.addEventListener("click", () => attempt(outbox.retry(message.requestId, Date.now())));
		discard.addEventListener("click", () => {
			outbox.discard(message.requestId);
			render(last);
		});
		const acts = element("div", "acts");
		acts.append(retry, discard);
		node.append(element("div", "error-line", "Not sent"), acts);
		return node;
	}

	function render(state) {
		last = state;
		const visible = state.messages.filter((message) => selected === undefined || message.about === undefined || message.about === selected).slice(-ROW_CAP);
		const pending = outbox.messages();
		const signature = JSON.stringify([selected, visible, pending]);
		updateSend();
		if (signature === shown.signature) return;
		const stuck = atBottom() || shown.signature === "";
		list.replaceChildren(...visible.map((message) => bubble(BUBBLE_CLASS[message.kind] ?? "m orch", `${message.sender} · ${clock(message.time)}`, message.text)), ...pending.map(outboxBubble));
		if (visible.length + pending.length === 0) list.append(element("p", "meta", "No messages yet. Write to the orchestrator below."));
		if (stuck) list.scrollTop = list.scrollHeight;
		else unseen += Math.max(0, visible.length - shown.count);
		shown = { signature, count: visible.length };
		showPill();
	}

	async function attempt(message) {
		if (message === undefined) return;
		render(last);
		const ok = await post({ text: message.text, requestId: message.requestId, ...(message.about === undefined ? {} : { childId: message.about }) });
		if (ok) {
			await onSent();
			outbox.confirm(message.requestId);
		} else outbox.fail(message.requestId);
		render(last);
	}

	function submit() {
		const text = input.value.trim();
		if (text === "" || !canSend()) return;
		input.value = "";
		fitRows(input);
		list.scrollTop = list.scrollHeight;
		attempt(outbox.add(text, selected, Date.now()));
	}

	form.addEventListener("submit", (event) => {
		event.preventDefault();
		submit();
	});
	input.addEventListener("keydown", (event) => {
		if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
		event.preventDefault();
		submit();
	});
	input.addEventListener("input", () => {
		fitRows(input);
		updateSend();
	});
	list.addEventListener("scroll", () => {
		if (!atBottom()) return;
		unseen = 0;
		showPill();
	});
	pill.addEventListener("click", () => {
		list.scrollTop = list.scrollHeight;
	});

	return {
		render,
		/** Show the chat of another team lead. Each team lead keeps its own field text for the session. */
		select(id) {
			if (id === selected) return;
			drafts.set(selected, input.value);
			selected = id;
			input.value = drafts.get(id) ?? "";
			input.placeholder = id === undefined ? "Message the orchestrator" : `Message the orchestrator about ${id}`;
			fitRows(input);
			shown = { signature: "", count: 0 };
			unseen = 0;
		},
		unseen: () => unseen,
		updateSend,
	};
}
