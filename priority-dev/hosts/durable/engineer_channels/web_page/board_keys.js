// The keys of the Board tab. They work only while the tab shows, never from a text field, and never with Ctrl, Alt or Meta.

const FIELDS = ["INPUT", "TEXTAREA", "SELECT"];
/** What one press of j or k scrolls in the reader, in pixels. */
const SCROLL_STEP = 40;

export function mountBoardKeys({ view, move, scroll, open, back, nextNew, fold, stepChannel }) {
	document.addEventListener("keydown", (event) => {
		const { key, target } = event;
		if (view.hidden || event.metaKey || event.ctrlKey || event.altKey || FIELDS.includes(target.tagName)) return;
		if (key === "Enter") {
			// Every other focused button keeps its own Enter.
			if (target === document.body || target.classList.contains("thread")) {
				event.preventDefault();
				open();
			}
			return;
		}
		const vertical = (step) => (target.closest("#board-reader") === null ? move(step) : scroll(step * SCROLL_STEP));
		const actions = {
			j: () => vertical(1),
			ArrowDown: () => vertical(1),
			k: () => vertical(-1),
			ArrowUp: () => vertical(-1),
			Escape: back,
			n: nextNew,
			e: fold,
			"[": () => stepChannel(-1),
			"]": () => stepChannel(1),
		};
		if (!Object.hasOwn(actions, key)) return;
		event.preventDefault();
		actions[key]();
	});
}
