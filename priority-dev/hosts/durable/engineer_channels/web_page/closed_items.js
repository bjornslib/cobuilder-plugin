// The disclosure "Closed items (n)" under the open items (interaction design 3.1, 6.2): every team lead, in the order of the host, newest first.
import { clock, element } from "./page_dom.js";

function row({ item, reason, closedAt, answer }) {
	const line = element("li");
	line.append(element("span", "why", reason), element("span", "what", `${item.number === undefined ? "" : `#${item.number} `}${item.text ?? ""}`), element("span", "at", clock(closedAt)));
	line.append(element("div", "said", answer));
	return line;
}

/** Mount the list into `#closed-items`. `load(path)` resolves the parsed JSON, or null when the host did not answer. A failed read keeps the last rows. */
export function mountClosedItems({ load }) {
	const details = element("details");
	const summary = element("summary", "", "Closed items");
	const body = element("div");
	details.append(summary, body);
	document.getElementById("closed-items").replaceChildren(details);
	let records = null;
	let failed = false;
	let loading = false;
	let shown = "";

	function rows() {
		if (records === null && !failed) return [element("div", "skeleton")];
		if (records === null) {
			const retry = element("button", "", "Retry");
			retry.addEventListener("click", () => {
				failed = false;
				draw();
				refresh();
			});
			return [element("div", "error-line", "The closed items did not load."), retry];
		}
		if (records.length === 0) return [element("p", "meta", "No item is closed yet.")];
		const list = element("ul", "closed");
		list.append(...records.map(row));
		return [list];
	}

	function draw() {
		const signature = JSON.stringify([records, failed]);
		if (signature === shown) return;
		shown = signature;
		summary.textContent = records === null ? "Closed items" : `Closed items (${records.length})`;
		body.replaceChildren(...rows());
	}

	async function refresh() {
		if (loading) return;
		loading = true;
		const answer = await load("/api/items/closed");
		loading = false;
		if (Array.isArray(answer)) records = answer;
		failed = !Array.isArray(answer);
		draw();
	}

	draw();
	return { refresh };
}
