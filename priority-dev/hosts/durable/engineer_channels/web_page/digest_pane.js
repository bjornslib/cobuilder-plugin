// The top pane, "Since you last looked": the summary, and the open attention items, those of the selected team lead first (interaction design P1, 6.4, 6.6, 3.3).
import { clock, element, fitRows } from "./page_dom.js";
import { orderItems, readingNote } from "./page_rules.js";

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

/** A grant item is the held start of a team lead. */
const isGrant = (item) => item.kind === "grant";
/** A cost-target item asks the engineer to raise, clear, or stop a goal at its budget. */
const isCostTarget = (item) => item.kind === "cost-target";
/** A question item asks the engineer, with or with no team lead. */
const isAsk = (item) => item.kind === "question" || item.kind === "process-exit";
/** Another item with no team lead is a held board post. */
const isBoardPost = (item) => item.childId === undefined && !isGrant(item) && !isAsk(item) && !isCostTarget(item);
const START_CARD_FALLBACKS = {
	already: "Already started.",
	full: "Maximum number of open co-orchestrators reached.",
	stale: "Start card changed or hash does not match.",
	unknown: "Start card not found.",
};

/** The host gives this token to each team lead of a repo. */
const REPO_TOKEN = "GITHUB_PERSONAL_ACCESS_TOKEN";

/** A model wrote the item text, and the answer is an input of the engineer. So no `secret:` or `repo:` word of it may grant. */
const inert = (text) => String(text).replace(/(secret|repo):/g, "$1 :");

/** The text that an answer to an item sends to the orchestrator. It names the item and its question, steer, or board post. */
const answerText = (item, text) => {
	const quoted = `${isAsk(item) ? "question" : isBoardPost(item) ? "board post" : "steer"} "${inert(item.text)}"`;
	const what = isGrant(item) ? grantWords(item.grant) : quoted;
	return `About attention item #${item.number} (the ${what}): ${text}`;
};

const grantWords = ({ task, secrets, repo }) =>
	`held start of a team lead with the names ${secrets.map((secret) => secret.name).join(", ") || "none"}${repo === null ? "" : ` and the repository ${repo}`}, for the task "${inert(task)}"`;

/** The task in full, and each name and the repo that Allow gives. All of it is data from the host fields. */
function grantBlock({ task, secrets, repo }) {
	const list = element("ul", "grant");
	list.setAttribute("aria-label", "Names that Allow gives");
	const rows = secrets.map(({ name, namedBefore }) => `secret ${name} — ${namedBefore ? "you named it before" : "you never named it"}`);
	if (repo !== null) rows.push(`repo ${repo}`);
	if (repo !== null && !secrets.some((secret) => secret.name === REPO_TOKEN)) rows.push(`token ${REPO_TOKEN} — comes with the repo`);
	list.append(...rows.map((row) => element("li", "", row)));
	return [element("div", "data", task), list];
}

/**
 * Mount the digest. `post(body)` sends one answer and resolves true when the host took it, `press(actionHash, decision, onReason)` presses Allow or Deny on
 * an item (Dismiss of a question is "deny") and resolves with the outcome of the host or null, `canSend()` is false while the host is down, and `onSent()` reloads the state.
 * An open Answer box keeps its text and its request id until the host takes the answer.
 */
export function mountDigestPane({ post, press, confirmStart, canSend, onSent }) {
	const title = document.getElementById("digest-title");
	const lastVisit = document.getElementById("last-visit");
	const span = document.getElementById("summary-span");
	const summary = document.getElementById("summary-text");
	const list = document.getElementById("items");
	const boxes = new Map();
	/** Draft USD amounts typed into `cost-target` cards, preserved across polls. */
	const raiseInputs = new Map();
	/** The press state of an item: "pressing", or the line of a failed press. */
	const presses = new Map();
	/** The press state of a start card: "sending:confirm", "sending:reject", or the line of a failed action. */
	const cardPresses = new Map();
	/** Start-card notices kept visible after the card leaves `startCards`. */
	const closedCardNotices = new Map();
	let shown = "";
	let last;

	function answerBox(item, box, closed) {
		const field = element("textarea");
		field.rows = 1;
		field.placeholder = "Answer the orchestrator";
		field.value = box.text;
		field.dataset.hash = item.actionHash;
		const send = element("button", "", box.status === "sending" ? "Sending…" : "Send");
		const sync = () => {
			box.text = field.value;
			fitRows(field);
			send.disabled = closed || field.value.trim() === "" || box.status === "sending" || !canSend();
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
		if (box.text.trim() === "" || !canSend() || !last.items.some((other) => other.actionHash === item.actionHash)) return;
		box.requestId ??= crypto.randomUUID();
		box.status = "sending";
		draw(last, true);
		const ok = await post({ text: answerText(item, box.text.trim()), requestId: box.requestId, childId: item.childId, ...(isAsk(item) ? { itemNumber: item.number } : {}) });
		if (ok) {
			boxes.delete(item.actionHash);
			await onSent();
		} else box.status = "failed";
		draw(last, true);
	}

	async function pressOn(item, decision, usd) {
		const hash = item.actionHash;
		if (!canSend() || presses.get(hash) === "pressing") return;
		presses.set(hash, "pressing");
		draw(last, true);
		let reason;
		const outcome = usd === undefined ? await press(hash, decision, (why) => (reason = why)) : await press(hash, decision, (why) => (reason = why), usd);
		// A failed start of a grant item stays with its cause as the reason, so the state reloads for it too.
		if (outcome === null || (outcome === "error" && !isGrant(item))) presses.set(hash, reason === undefined ? "Not sent. Try again." : `Not sent. ${reason}`);
		else {
			presses.delete(hash);
			raiseInputs.delete(hash);
			await onSent();
		}
		draw(last, true);
	}

	/** A press button: `data-press` is "allow", "deny", or "dismiss", which denies. */
	function pressButton(item, kind, label) {
		const button = element("button", "", label);
		button.dataset.press = kind;
		button.disabled = !canSend() || presses.get(item.actionHash) === "pressing";
		button.addEventListener("click", () => pressOn(item, kind === "dismiss" ? "deny" : kind));
		return button;
	}

	function costTargetActions(item) {
		const busy = presses.get(item.actionHash) === "pressing";
		const input = element("input");
		input.type = "number";
		input.setAttribute("step", "any");
		input.setAttribute("min", "0");
		input.placeholder = "New budget USD";
		input.setAttribute("aria-label", "New cost target USD");
		input.dataset.costHash = item.actionHash;
		input.value = raiseInputs.get(item.actionHash) ?? "";
		input.disabled = !canSend() || busy;
		input.addEventListener("input", () => raiseInputs.set(item.actionHash, input.value));
		const raiseBtn = element("button", "", "Raise");
		raiseBtn.type = "button";
		raiseBtn.dataset.press = "raise";
		raiseBtn.disabled = !canSend() || busy;
		raiseBtn.addEventListener("click", () => {
			const raw = input.value.trim();
			const amount = Number(raw);
			if (raw === "" || !Number.isFinite(amount) || amount <= 0) {
				presses.set(item.actionHash, "New cost target must be a positive number.");
				return draw(last, true);
			}
			void pressOn(item, "raise", amount);
		});
		const clearBtn = element("button", "", "Clear");
		clearBtn.type = "button";
		clearBtn.dataset.press = "clear";
		clearBtn.disabled = !canSend() || busy;
		clearBtn.addEventListener("click", () => pressOn(item, "raise", null));
		const stopBtn = element("button", "", "Stop");
		stopBtn.type = "button";
		stopBtn.dataset.press = "stop";
		stopBtn.disabled = !canSend() || busy;
		stopBtn.addEventListener("click", () => pressOn(item, "stop"));
		return [input, raiseBtn, clearBtn, stopBtn];
	}

	/** What the card says about the item, above its reason. */
	function saidOf(item) {
		if (isGrant(item)) return grantBlock(item.grant);
		if (isAsk(item) || isCostTarget(item)) return [element("div", "data", item.text)];
		const board = isBoardPost(item);
		return [element("div", board ? "board-post" : "", `The orchestrator wants to ${board ? "post on the board" : "steer"}: "${item.text}"`)];
	}

	const kindOf = (item) =>
		item.label ??
		(isGrant(item)
			? "Grant"
			: isCostTarget(item)
				? "stopped at cost target"
				: item.kind === "process-exit"
					? "Process ended"
					: isAsk(item)
						? "Question"
						: `${item.verdict} · steer gate`);

	const actionsOf = (item) => (isAsk(item) ? [pressButton(item, "dismiss", "Dismiss")] : [pressButton(item, "allow", "Allow"), pressButton(item, "deny", "Deny")]);

	function itemCard(item) {
		const box = boxes.get(item.actionHash);
		const closed = !last.items.some((other) => other.actionHash === item.actionHash);
		const failed = item.verdict === "DENY" || item.kind === "process-exit";
		const card = element("div", `item${failed ? " deny" : ""}${box === undefined ? "" : " open"}`);
		const owner = item.owner ?? "chief";
		const lead = item.childId === undefined ? "" : ` · ${item.childId}`;
		const kind = element("span", "kind", `${kindOf(item)} · #${item.number}${lead}`);
		kind.append(element("span", "chip", item.level), element("span", "chip", owner));
		const head = element("div", "head");
		head.append(kind, element("span", "meta", clock(item.time)));
		card.append(head, ...saidOf(item), element("div", "meta", item.reason));
		if (box !== undefined) {
			card.append(...answerBox(item, box, closed));
			if (closed) card.append(element("div", "error-line", "This item closed. Your text is kept here to copy."));
			return card;
		}
		const acts = element("div", "acts");
		const state = presses.get(item.actionHash);
		if (isCostTarget(item)) {
			acts.append(...costTargetActions(item));
		} else {
			const open = element("button", "", "Answer…");
			open.disabled = !canSend();
			open.addEventListener("click", () => {
				boxes.set(item.actionHash, { item, text: "", status: "idle" });
				draw(last, true);
				list.querySelector(`textarea[data-hash="${item.actionHash}"]`)?.focus();
			});
			acts.append(open, ...actionsOf(item));
		}
		card.append(acts);
		if (state !== undefined && state !== "pressing") card.append(element("div", "error-line", state));
		return card;
	}

	/** The items that closed while their box holds text: their cards stay. A box with no text goes with its item. */
	function closedWithText(items) {
		const kept = [];
		for (const [hash, box] of boxes) {
			if (items.some((item) => item.actionHash === hash)) continue;
			if (box.text.trim() === "") boxes.delete(hash);
			else kept.push(box.item);
		}
		return kept;
	}

	/** The cards: the items of `lead` first, then the other items under their heading. With no lead, all in one list. */
	function cardsOf(lead, items) {
		const own = items.filter((item) => lead === undefined || item.childId === lead.id);
		const others = items.filter((item) => !own.includes(item));
		return [...own.map(itemCard), ...(others.length === 0 ? [] : [element("div", "group", "Other team leads"), ...others.map(itemCard)])];
	}

	async function confirmCard(card, decision) {
		const current = cardPresses.get(card.cardId);
		if (!confirmStart || !canSend() || current === "sending:confirm" || current === "sending:reject") return;
		cardPresses.set(card.cardId, `sending:${decision}`);
		draw(last, true);
		const result = await confirmStart({ cardId: card.cardId, hash: card.hash, decision });
		const outcome = typeof result === "string" ? result : (result?.outcome ?? null);
		const reason = typeof result === "object" && result !== null ? result.reason : undefined;
		if (outcome === null) {
			cardPresses.set(card.cardId, "Not sent. Try again.");
		} else if (outcome === "started" || outcome === "rejected") {
			cardPresses.delete(card.cardId);
			closedCardNotices.delete(card.cardId);
			await onSent();
		} else {
			const message = reason ?? START_CARD_FALLBACKS[outcome] ?? "Not sent. Try again.";
			cardPresses.set(card.cardId, message);
			if (outcome === "already" || outcome === "unknown") closedCardNotices.set(card.cardId, { card, message });
			await onSent();
		}
		draw(last, true);
	}

	function startCardButton(card, decision, label) {
		const state = cardPresses.get(card.cardId);
		const sending = state === "sending:confirm" || state === "sending:reject";
		const text = state === `sending:${decision}` ? (decision === "confirm" ? "Starting…" : "Rejecting…") : label;
		const button = element("button", "", text);
		button.type = "button";
		button.dataset.press = decision;
		button.disabled = !canSend() || sending;
		button.addEventListener("click", () => confirmCard(card, decision));
		return button;
	}

	function startCardHead(card) {
		const kind = element("span", "kind", `Start card · #${card.number}`);
		kind.append(element("span", "chip", card.name));
		const head = element("div", "head");
		head.append(kind);
		return head;
	}

	function startCardElement(card) {
		const el = element("div", "item start-card");
		const listEl = element("ul", "grant");
		const rows = [];
		if (card.repo !== undefined) rows.push(`repo ${card.repo}`);
		for (const secret of card.derivedSecrets ?? card.secrets ?? []) rows.push(`secret ${secret}`);
		rows.push(`orchestrator ${card.orchestratorModel}`, `team lead ${card.teamLeadModel}`);
		listEl.append(...rows.map((row) => element("li", "", row)));
		const acts = element("div", "acts");
		acts.append(startCardButton(card, "confirm", "Confirm"), startCardButton(card, "reject", "Reject"));
		el.append(startCardHead(card), element("div", "data", card.goal), listEl, acts);
		const state = cardPresses.get(card.cardId);
		if (state !== undefined && state !== "sending:confirm" && state !== "sending:reject") el.append(element("div", "error-line", state));
		return el;
	}

	function closedCardNoticeElement({ card, message }) {
		const el = element("div", "item start-card");
		el.append(startCardHead(card), element("div", "data", card.goal), element("div", "error-line", message));
		return el;
	}

	function draw(view, force = false) {
		last = view;
		const gone = closedWithText(view.items);
		const items = orderItems([...view.items, ...gone]);
		const startCards = view.startCards ?? [];
		const openCardIds = new Set(startCards.map((c) => c.cardId));
		const closedNotices = [...closedCardNotices.values()].filter(({ card }) => !openCardIds.has(card.cardId));
		const signature = JSON.stringify([view.lead?.id, items, gone.length, startCards, closedNotices, [...boxes].map(([hash, box]) => [hash, box.status]), [...presses], [...cardPresses], canSend()]);
		if (signature === shown && !force) return;
		shown = signature;
		const focused = document.activeElement?.dataset?.hash;
		const focusedCost = document.activeElement?.dataset?.costHash;
		list.replaceChildren(...startCards.map(startCardElement), ...closedNotices.map(closedCardNoticeElement), ...cardsOf(view.lead, items));
		if (focused !== undefined) list.querySelector(`textarea[data-hash="${focused}"]`)?.focus();
		if (focusedCost !== undefined) list.querySelector(`input[data-cost-hash="${focusedCost}"]`)?.focus();
	}

	return {
		/** Draw the pane for `lead` (undefined with no team lead), every open item, open start cards, the last visit, and the time the view opened. */
		render({ lead, items, startCards = [], visitedAt, openedAt }) {
			title.textContent = lead === undefined ? "Since you last looked" : `${lead.id} — since you last looked`;
			lastVisit.textContent = lead === undefined ? "" : visitedAt === null ? "first visit" : `last visit ${clock(visitedAt)}`;
			span.textContent = lead === undefined ? "" : `${visitedAt === null ? "first visit" : clock(visitedAt)} → ${clock(openedAt)} · ${lead.task} · ${lead.status}${lead.reading === undefined ? "" : ` · ${readingNote(lead.reading)}`}`;
			const total = items.length + startCards.length;
			summary.textContent =
				lead === undefined && total === 0
					? "No team lead is running. You can still talk to the orchestrator below."
					: total === 0
						? "Nothing needs you."
						: `${plural(total, "item needs", "items need")} you.`;
			draw({ lead, items, startCards });
		},
		/** Re-evaluate button disabled state when host link status changes. */
		update() {
			if (last !== undefined) draw(last);
		},
	};
}
