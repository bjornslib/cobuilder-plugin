import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDocument, type FakeElement } from "../../test_support/fake_page_document.ts";
import { exportOf } from "../../test_support/host_modules.ts";
import { idsNamedBy, idsOf, moduleScriptsOf, relativeImportsOf } from "../../test_support/web_channel_modules.ts";

// ensemble-shapes Slice 5: the goal budget and spend UI component (`web_page/cost_field.js`) and its wiring in `index.html` and `page_view.js`.

const PAGE_DIR = import.meta.dirname;
const HTML = readFileSync(join(PAGE_DIR, "index.html"), "utf8");
const COST_TARGET_ID = "cost-target";

type CostState = {
	spend: number;
	budget: number | null;
	uncounted: string[];
	unknownPriceModels: string[];
};

type SaveAnswer = { status: number; body: { error?: string; budget?: number | null } } | null;
type CostField = { render(state: CostState): void; updateSave?(): void };
type MountCostField = (deps: { save(body: { usd: number | null }): Promise<SaveAnswer>; canSend(): boolean }) => CostField;

let doc: FakeDocument;
const holder = globalThis as { document?: unknown };
const root = () => doc.getElementById(COST_TARGET_ID) as FakeElement;

beforeEach(() => {
	doc = new FakeDocument([COST_TARGET_ID]);
	holder.document = doc;
});

afterEach(() => {
	delete holder.document;
});

async function flush(): Promise<void> {
	for (let turn = 0; turn < 10; turn++) await Promise.resolve();
	const { promise, resolve } = Promise.withResolvers<void>();
	setImmediate(resolve);
	await promise;
}

const baseState = (over: Partial<CostState> = {}): CostState => ({
	spend: 1.25,
	budget: 12.5,
	uncounted: ["stop reader", "workspace inspector", "policy decider"],
	unknownPriceModels: [],
	...over,
});

async function mounted(answer: SaveAnswer = { status: 200, body: { budget: 12.5 } }, up = true) {
	const mountCostField = await exportOf<MountCostField>("../engineer_channels/web_page/cost_field.js", "mountCostField");
	const saves: { usd: number | null }[] = [];
	const field = mountCostField({
		save: async (body) => {
			saves.push(body);
			return answer;
		},
		canSend: () => up,
	});
	const input = () => root().querySelector("input") as FakeElement;
	const form = () => root().querySelector("form") as FakeElement;
	const buttons = () => root().querySelectorAll("button");
	const saveButton = () => buttons().find((b) => /save|set/i.test(b.textContent) || b.type === "submit") ?? buttons()[0]!;
	const clearButton = () => buttons().find((b) => /clear/i.test(b.textContent));
	const type = (value: string) => {
		input().value = value;
		input().dispatchEvent({ type: "input" });
	};
	const submit = async () => {
		form().dispatchEvent({ type: "submit" });
		await flush();
	};
	return { field, saves, input, form, saveButton, clearButton, type, submit };
}

function pageScripts(): string[] {
	const queue = moduleScriptsOf(HTML).map((src) => join(PAGE_DIR, src));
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

describe("cost_field renders spend, budget, uncounted sources, and unknown-price warnings", () => {
	it("shows spend, budget, and Not enforced yet", async () => {
		const { field, input } = await mounted();
		field.render(baseState());
		const text = root().textContent;
		expect(text).toContain("$1.25");
		expect(text).toContain("$12.50");
		expect(text).toMatch(/not enforced yet/i);
		expect(Number(input().value)).toBe(12.5);
	});

	it("shows when no budget is set", async () => {
		const { field } = await mounted();
		field.render(baseState({ spend: 0.4, budget: null }));
		const text = root().textContent;
		expect(text).toContain("$0.40");
		expect(text).toMatch(/no budget|unset/i);
	});

	it("lists all uncounted sources", async () => {
		const { field } = await mounted();
		field.render(baseState());
		const text = root().textContent.toLowerCase();
		expect(text).toContain("stop reader");
		expect(text).toContain("workspace inspector");
		expect(text).toContain("policy decider");
	});

	it("shows an unknown-price warning listing affected models only when unknownPriceModels is non-empty", async () => {
		const { field } = await mounted();
		field.render(baseState({ unknownPriceModels: [] }));
		expect(root().textContent).not.toMatch(/unknown[- ]price|unpriced/i);

		field.render(baseState({ unknownPriceModels: ["ollama/qwen-local", "faux/scripted"] }));
		const text = root().textContent;
		expect(text).toMatch(/unknown[- ]price|unpriced|incomplete/i);
		expect(text).toContain("ollama/qwen-local");
		expect(text).toContain("faux/scripted");
	});
});

describe("cost_field edits, clears, and validates the budget", () => {
	it("saves a valid budget and preserves unsaved edits across background poll refreshes", async () => {
		const { field, saves, input, type, submit } = await mounted({ status: 200, body: { budget: 20.5 } });
		field.render(baseState({ budget: 12.5 }));
		type("20.5");
		field.render(baseState({ spend: 2.0, budget: 12.5 }));
		expect(input().value).toBe("20.5");
		await submit();
		expect(saves).toEqual([{ usd: 20.5 }]);
	});

	it("clears an existing budget by sending { usd: null }", async () => {
		const { field, saves, clearButton } = await mounted({ status: 200, body: { budget: null } });
		field.render(baseState({ budget: 12.5 }));
		const clear = clearButton();
		expect(clear, "cost field must provide a Clear button").toBeDefined();
		clear!.click();
		await flush();
		expect(saves).toEqual([{ usd: null }]);
	});

	it("disables saving when the host is down", async () => {
		const { field, saves, saveButton, type, submit } = await mounted(undefined, false);
		field.render(baseState());
		expect(saveButton().disabled).toBe(true);
		type("18");
		await submit();
		expect(saves).toEqual([]);
	});

	it.each(["0", "-5", "abc", "Infinity"])("shows a validation error on bad value %j without posting", async (bad) => {
		const { field, saves, type, submit } = await mounted();
		field.render(baseState());
		type(bad);
		await submit();
		expect(saves).toEqual([]);
		expect(root().textContent).toMatch(/positive|number|invalid|must be|greater than 0/i);
	});

	it("shows the error returned by the host on 400 and preserves the typed value", async () => {
		const { field, input, type, submit } = await mounted({ status: 400, body: { error: "usd must be a positive number" } });
		field.render(baseState());
		type("99");
		await submit();
		expect(root().textContent).toContain("usd must be a positive number");
		expect(input().value).toBe("99");
	});
});

describe("the page integrates cost_field and POST /api/cost-target", () => {
	it("has #cost-target in index.html, matches all script ids, and posts to /api/cost-target", () => {
		const ids = idsOf(HTML);
		expect(ids.has(COST_TARGET_ID), "index.html must contain #cost-target").toBe(true);
		const scripts = pageScripts();
		const named = scripts.flatMap(idsNamedBy);
		expect(named.filter((id) => !ids.has(id))).toEqual([]);
		expect(scripts.some((script) => /["'`]\/api\/cost-target["'`]/.test(script))).toBe(true);
	});

	it("renders budget/spend from GET /api/state and submits new budgets to POST /api/cost-target", async () => {
		const holderOf = globalThis as Record<string, unknown>;
		const names = ["location", "history", "sessionStorage", "localStorage", "fetch", "addEventListener", "window"];
		const saved = new Map(names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
		const stub = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
		vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
		try {
			doc = new FakeDocument([...idsOf(HTML)]);
			holder.document = doc;
			(doc.getElementById("centre") as FakeElement).style.setProperty = () => {};
			(doc.getElementById("settings-view") as FakeElement).hidden = true;
			(doc.getElementById("page-gate") as FakeElement).hidden = true;

			const posts: { path: string; body: unknown }[] = [];
			stub("location", { hash: "", pathname: "/", reload() {} });
			stub("history", { replaceState() {} });
			stub("sessionStorage", { getItem: () => "token-1", setItem() {}, removeItem() {} });
			stub("localStorage", { getItem: () => null, setItem() {}, removeItem() {} });
			stub("addEventListener", () => {});
			stub("window", { addEventListener() {} });
			stub("fetch", async (path: string, init?: { method?: string; body?: string }) => {
				if (init?.method === "POST") posts.push({ path, body: JSON.parse(init.body ?? "null") });
				const state = {
					messages: [],
					teamLeads: [],
					attention: [],
					spend: 3.25,
					budget: 10,
					uncounted: ["stop reader", "workspace inspector", "policy decider"],
					unknownPriceModels: ["ollama/qwen-local"],
				};
				const ok = path === "/api/state" || init?.method === "POST";
				return { ok, status: ok ? 200 : 404, json: async () => (path === "/api/state" ? state : { budget: 25 }) };
			});

			vi.resetModules();
			await import("./page_view.js" as string);
			await flush();

			const container = doc.getElementById(COST_TARGET_ID);
			expect(container, "index.html must hold #cost-target").not.toBeNull();
			expect(container!.textContent).toContain("$3.25");
			expect(container!.textContent).toContain("$10.00");
			expect(container!.textContent).toContain("ollama/qwen-local");

			const input = container!.querySelector("input")!;
			const form = container!.querySelector("form")!;
			expect(input, "#cost-target must render an input").not.toBeNull();
			expect(form, "#cost-target must render a form").not.toBeNull();
			input.value = "25";
			input.dispatchEvent({ type: "input" });
			form.dispatchEvent({ type: "submit" });
			await flush();

			expect(posts).toContainEqual({ path: "/api/cost-target", body: { usd: 25 } });
		} finally {
			vi.useRealTimers();
			vi.resetModules();
			for (const [name, descriptor] of saved) {
				if (descriptor === undefined) delete holderOf[name];
				else Object.defineProperty(globalThis, name, descriptor);
			}
		}
	});
});
