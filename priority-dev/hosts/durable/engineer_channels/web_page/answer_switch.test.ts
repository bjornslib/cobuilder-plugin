import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FakeDocument, type FakeElement } from "../../test_support/fake_page_document.ts";
import { exportOf } from "../../test_support/host_modules.ts";
import { idsNamedBy, moduleScriptsOf, relativeImportsOf } from "../../test_support/web_channel_modules.ts";

// policy-deciders slice 2, the switch on the page (03-program-design.md, "Interaction note"). The header holds a control with role="switch"
// and aria-checked, whose id the page scripts name, and a page script posts to /api/policy. `answer_switch.js` exports
// `mountAnswerSwitch({ setAnswers })`: it finds the element with id "answer-switch", and `render(answerSwitch)` draws on, off, custom, or error.
// A click calls `setAnswers(answers)`, which posts to /api/policy and resolves with the `answerSwitch` of the host, or null when the host
// refused the change or the request failed. The switch waits for that answer. The tests read structure only, never the words of the page.

const PAGE_DIR = import.meta.dirname;
const SWITCH_ID = "answer-switch";

type SetAnswers = (answers: boolean) => Promise<string | null>;
type AnswerSwitch = { render(answerSwitch: string): void };
type MountAnswerSwitch = (deps: { setAnswers: SetAnswers }) => AnswerSwitch;

let doc: FakeDocument;
const holder = globalThis as { document?: unknown };

beforeEach(() => {
	doc = new FakeDocument([SWITCH_ID]);
	holder.document = doc;
});

afterEach(() => {
	delete holder.document;
});

/** Let the promise of a change settle, and the switch draw its result. */
async function flush(): Promise<void> {
	for (let turn = 0; turn < 5; turn++) await Promise.resolve();
	const { promise, resolve } = Promise.withResolvers<void>();
	setImmediate(resolve);
	await promise;
}

/** Mount the switch with a `setAnswers` that records each call and resolves only when the test says so, and draw `state`. */
async function mounted(state: string) {
	const mountAnswerSwitch = await exportOf<MountAnswerSwitch>("../engineer_channels/web_page/answer_switch.js", "mountAnswerSwitch");
	const calls: boolean[] = [];
	const answers: ((answerSwitch: string | null) => void)[] = [];
	const control = mountAnswerSwitch({
		setAnswers: (value) => {
			calls.push(value);
			const { promise, resolve } = Promise.withResolvers<string | null>();
			answers.push(resolve);
			return promise;
		},
	});
	control.render(state);
	return { calls, answer: (answerSwitch: string | null) => answers.shift()?.(answerSwitch), control };
}

const switchElement = () => doc.getElementById(SWITCH_ID) as FakeElement;
const tooltipOf = (element: FakeElement) => element.getAttribute("title") ?? element.title;

describe("the answer switch draws the state of the host", () => {
	it.each([
		["on", "true"],
		["off", "false"],
	])("%s gives aria-checked %s, and the switch takes a click", async (state, checked) => {
		await mounted(state);
		expect(switchElement().getAttribute("aria-checked")).toBe(checked);
		expect(switchElement().disabled).toBe(false);
	});

	it.each(["custom", "error"])("%s disables the switch and gives it a reason in a tooltip", async (state) => {
		const { calls } = await mounted(state);
		expect(switchElement().disabled).toBe(true);
		expect(tooltipOf(switchElement()).length).toBeGreaterThan(0);
		switchElement().click();
		await flush();
		expect(calls).toEqual([]);
	});

	it("follows the next state that the page reads, such as a hand edit of the file", async () => {
		const { control } = await mounted("on");
		control.render("off");
		expect(switchElement().getAttribute("aria-checked")).toBe("false");
		control.render("error");
		expect(switchElement().disabled).toBe(true);
		control.render("on");
		expect(switchElement().getAttribute("aria-checked")).toBe("true");
		expect(switchElement().disabled).toBe(false);
	});
});

describe("a click on the answer switch", () => {
	it.each([
		["off", true, "on", "true"],
		["on", false, "off", "false"],
	])("from %s asks for answers %s, waits disabled with no change, and then shows %s", async (state, wanted, after, checked) => {
		const { calls, answer } = await mounted(state);
		const before = switchElement().getAttribute("aria-checked");
		switchElement().click();
		await flush();
		expect(calls).toEqual([wanted]);
		expect(switchElement().disabled, "the switch waits disabled").toBe(true);
		expect(switchElement().getAttribute("aria-checked"), "no change before the answer of the host").toBe(before);
		switchElement().click();
		await flush();
		expect(calls, "no second request while it waits").toHaveLength(1);
		answer(after);
		await flush();
		expect(switchElement().getAttribute("aria-checked")).toBe(checked);
		expect(switchElement().disabled).toBe(false);
	});

	it("keeps its state when the host refuses the change, and takes a click again", async () => {
		const { calls, answer } = await mounted("off");
		switchElement().click();
		await flush();
		answer(null);
		await flush();
		expect(switchElement().getAttribute("aria-checked")).toBe("false");
		expect(switchElement().disabled).toBe(false);
		switchElement().click();
		await flush();
		expect(calls).toEqual([true, true]);
	});
});

describe("the page holds the answer switch", () => {
	const html = readFileSync(join(PAGE_DIR, "index.html"), "utf8");

	/** The text of every page script that the module scripts of the page load, by their relative imports. */
	function pageScripts(): string[] {
		const queue = moduleScriptsOf(html).map((src) => join(PAGE_DIR, src));
		const seen = new Set<string>();
		const scripts: string[] = [];
		while (queue.length > 0) {
			const file = queue.shift() as string;
			if (seen.has(file)) continue;
			seen.add(file);
			const script = readFileSync(file, "utf8");
			scripts.push(script);
			queue.push(...relativeImportsOf(script).map((specifier) => join(file, "..", specifier)));
		}
		return scripts;
	}

	it("has a control with role switch, aria-checked, and the id of the switch in the header, and the page scripts name it", () => {
		const header = /<header\b[^>]*\bid\s*=\s*["']header["'][^>]*>([\s\S]*?)<\/header>/.exec(html)?.[1] ?? "";
		const control = /<[a-z]+\b[^>]*\brole\s*=\s*["']switch["'][^>]*>/.exec(header)?.[0] ?? "";
		expect(control, "a control with role switch in the header").not.toBe("");
		expect(control).toMatch(/\baria-checked\s*=/);
		expect(control).toMatch(new RegExp(`\\bid\\s*=\\s*["']${SWITCH_ID}["']`));
		expect(pageScripts().flatMap(idsNamedBy)).toContain(SWITCH_ID);
	});

	it("has a page script that posts to /api/policy", () => {
		expect(pageScripts().some((script) => /["'`]\/api\/policy["'`]/.test(script))).toBe(true);
	});
});
