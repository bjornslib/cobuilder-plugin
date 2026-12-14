// The centre of the page: the split between the two panes, the grab bar, and the Full buttons (interaction design 5.6, 6.3, P6, P15).

const SPLIT_KEY = "priority.splitTopPct";
const [MIN_PCT, MAX_PCT, DEFAULT_PCT] = [15, 85, 42];
const DRAG_THRESHOLD_PX = 4;

const clampPct = (pct) => Math.min(MAX_PCT, Math.max(MIN_PCT, pct));

/**
 * Wire the grab bar and the Full buttons. `labelOf(mode)` gives the bar label of a full pane ("max-digest" or "max-chat"). The page loads in
 * split with the last dragged value, and never in a full pane. Returns `refresh`, which redraws the label after new data.
 */
export function mountCentreSplit(labelOf) {
	const centre = document.getElementById("centre");
	const grab = document.getElementById("grab-bar");
	const label = document.getElementById("grab-label");
	const fulls = [document.getElementById("digest-full"), document.getElementById("chat-full")];
	let mode = "split";

	const setPct = (pct) => {
		centre.style.setProperty("--top", `${pct}%`);
		grab.setAttribute("aria-valuenow", String(Math.round(pct)));
	};
	const refresh = () => {
		const shown = mode === "split" ? { text: "", fresh: false } : labelOf(mode);
		label.textContent = shown.text;
		label.classList.toggle("fresh", shown.fresh);
	};
	const setMode = (next) => {
		mode = next;
		centre.classList.remove("max-digest", "max-chat");
		if (mode !== "split") centre.classList.add(mode);
		for (const button of fulls) {
			const pressed = button.dataset.max === mode;
			button.textContent = pressed ? "⤡ Restore" : "⤢ Full";
			button.setAttribute("aria-pressed", String(pressed));
		}
		refresh();
	};

	setPct(clampPct(Number(localStorage.getItem(SPLIT_KEY)) || DEFAULT_PCT));
	for (const button of fulls) button.addEventListener("click", () => setMode(mode === button.dataset.max ? "split" : button.dataset.max));

	let drag = null;
	grab.addEventListener("pointerdown", (event) => {
		drag = { y: event.clientY, moved: false };
		grab.setPointerCapture(event.pointerId);
	});
	grab.addEventListener("pointermove", (event) => {
		if (drag === null || (!drag.moved && Math.abs(event.clientY - drag.y) < DRAG_THRESHOLD_PX)) return;
		if (!drag.moved) {
			drag.moved = true;
			centre.classList.add("dragging");
			setMode("split");
		}
		const box = centre.getBoundingClientRect();
		setPct(clampPct(((event.clientY - box.top) / box.height) * 100));
	});
	grab.addEventListener("pointerup", () => {
		if (drag?.moved) localStorage.setItem(SPLIT_KEY, grab.getAttribute("aria-valuenow"));
		else if (drag !== null) setMode("split");
		centre.classList.remove("dragging");
		drag = null;
	});
	grab.addEventListener("keydown", (event) => {
		const step = { ArrowUp: -5, ArrowDown: 5 }[event.key];
		if (event.key === "Enter") setMode("split");
		if (step === undefined) return;
		event.preventDefault();
		setMode("split");
		setPct(clampPct(Number(grab.getAttribute("aria-valuenow")) + step));
		localStorage.setItem(SPLIT_KEY, grab.getAttribute("aria-valuenow"));
	});
	return { refresh, mode: () => mode };
}
