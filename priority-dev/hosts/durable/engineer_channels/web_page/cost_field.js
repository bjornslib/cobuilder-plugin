// The goal budget and spend control in the Work view sidebar: shows spend, budget, uncounted sources, unknown-price warnings, and edits/clears the budget.
import { element } from "./page_dom.js";

const usdText = (value) => `$${value.toFixed(2)}`;

function normalizeState(next) {
	return {
		spend: typeof next?.spend === "number" && Number.isFinite(next.spend) ? next.spend : 0,
		budget: typeof next?.budget === "number" && Number.isFinite(next.budget) ? next.budget : null,
		uncounted: Array.isArray(next?.uncounted) ? next.uncounted : [],
		unknownPriceModels: Array.isArray(next?.unknownPriceModels) ? next.unknownPriceModels : [],
		stoppedAtCostTarget: next?.stoppedAtCostTarget === true,
	};
}

function buildField(root) {
	const summary = element("div", "cost-summary");
	const bar = element("div", "cost-bar");
	bar.setAttribute("role", "progressbar");
	bar.setAttribute("aria-valuemin", "0");
	bar.setAttribute("aria-valuemax", "100");
	bar.setAttribute("aria-label", "Goal budget spend");
	bar.hidden = true;
	const barFill = element("div", "cost-bar-fill");
	bar.append(barFill);
	const uncountedEl = element("div", "meta cost-uncounted");
	const unknownEl = element("div", "cost-unknown");
	unknownEl.hidden = true;
	const form = element("form", "cost-form");
	const input = element("input");
	input.type = "text";
	input.placeholder = "Budget USD";
	input.setAttribute("aria-label", "Goal budget USD");
	const saveBtn = element("button", "", "Save");
	saveBtn.type = "submit";
	const clearBtn = element("button", "", "Clear");
	clearBtn.type = "button";
	const errorEl = element("div", "error-line");
	errorEl.hidden = true;
	form.append(input, saveBtn, clearBtn);
	root.replaceChildren(summary, bar, uncountedEl, unknownEl, form, errorEl);
	return { summary, bar, barFill, uncountedEl, unknownEl, form, input, saveBtn, clearBtn, errorEl };
}

export function mountCostField({ save, canSend }) {
	const root = document.getElementById("cost-target");
	if (root === null) return { render() {}, updateSave() {} };
	const ui = buildField(root);
	let last;
	let edited = false;
	let busy = false;

	const showError = (text) => {
		ui.errorEl.textContent = text;
		ui.errorEl.hidden = text === "";
	};

	function updateSave() {
		const up = canSend();
		ui.saveBtn.disabled = busy || !up;
		ui.saveBtn.textContent = busy ? "Saving…" : "Save";
		ui.clearBtn.disabled = busy || !up || (last !== undefined && last.budget === null);
	}

	function render(rawState) {
		const next = normalizeState(rawState);
		last = next;
		if (next.budget === null) {
			ui.summary.textContent = next.stoppedAtCostTarget
				? `Spend: ${usdText(next.spend)} · stopped at cost target`
				: `Spend: ${usdText(next.spend)} · No budget set`;
			ui.bar.hidden = true;
			ui.bar.removeAttribute("aria-valuenow");
			ui.barFill.style.width = "0%";
			ui.barFill.classList.remove("over");
		} else {
			ui.summary.textContent = next.stoppedAtCostTarget
				? `${usdText(next.spend)} of ${usdText(next.budget)} · stopped at cost target`
				: `${usdText(next.spend)} of ${usdText(next.budget)} · Budget active`;
			const pct = next.budget <= 0 ? (next.spend > 0 ? 100 : 0) : Math.max(0, Math.min(100, (next.spend / next.budget) * 100));
			ui.bar.hidden = false;
			ui.bar.setAttribute("aria-valuenow", String(Math.round(pct)));
			ui.barFill.style.width = `${Number(pct.toFixed(2))}%`;
			ui.barFill.classList.toggle("over", next.stoppedAtCostTarget || next.spend >= next.budget);
		}
		ui.uncountedEl.textContent = next.uncounted.length === 0 ? "" : `Uncounted: ${next.uncounted.join(", ")}`;
		ui.uncountedEl.hidden = next.uncounted.length === 0;
		const hasUnknown = next.unknownPriceModels.length > 0;
		ui.unknownEl.textContent = hasUnknown ? `Unknown price (incomplete spend): ${next.unknownPriceModels.join(", ")}` : "";
		ui.unknownEl.hidden = !hasUnknown;
		if (!edited) ui.input.value = next.budget === null ? "" : String(next.budget);
		updateSave();
	}

	async function postBudget(usd) {
		if (busy || !canSend()) return;
		busy = true;
		showError("");
		updateSave();
		const answer = await save({ usd });
		busy = false;
		if (answer === null) showError("Not saved. The host did not answer.");
		else if (answer.status !== 200) showError(answer.body?.error ?? "Not saved.");
		else {
			edited = false;
			const nextBudget = answer.body?.budget !== undefined ? answer.body.budget : usd;
			if (last !== undefined) render({ ...last, budget: nextBudget });
			else ui.input.value = nextBudget === null ? "" : String(nextBudget);
		}
		updateSave();
	}

	ui.input.addEventListener("input", () => {
		edited = true;
		showError("");
	});

	ui.form.addEventListener("submit", (event) => {
		event.preventDefault();
		if (busy || !canSend()) return;
		const raw = ui.input.value.trim();
		const usd = Number(raw);
		if (raw === "" || !Number.isFinite(usd) || usd <= 0) {
			showError("Budget must be a positive number.");
			return;
		}
		void postBudget(usd);
	});

	ui.clearBtn.addEventListener("click", () => {
		void postBudget(null);
	});

	return { render, updateSave };
}
