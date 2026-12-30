import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDocument, type FakeElement } from "../../test_support/fake_page_document.ts";
import { idsOf } from "../../test_support/web_channel_modules.ts";
import { clock } from "./page_dom.js";

// Slice 21: the closed list of the page (interaction design 3.1 ClosedItems, 4.1, 6.2). The entry script `page_view.js` runs on a fake document.
// The pinned structure: `index.html` holds `#closed-items`, and the page builds in it a `summary` "Closed items (n)" and, once it is open, one
// `li` for each record of `GET /api/items/closed`, in the order of the host, which is newest first.

const PAGE_DIR = import.meta.dirname;
const HTML = readFileSync(join(PAGE_DIR, "index.html"), "utf8");
const NOW = Date.now();
const LEAD_7 = { id: "team-lead-7", task: "Fix the reader queue", status: "working", lastActivity: NOW, openItems: 0 };
const LEAD_8 = { id: "team-lead-8", task: "Fix the writer queue", status: "needs you", lastActivity: NOW, openItems: 1 };

const record = (number: number, reason: string, childId: string, text: string, answer: string, closedAt: number) => ({
	item: { actionHash: `hash-${number}`, kind: "question", childId, number, text, level: "N1", time: closedAt - 60_000 },
	reason,
	by: "engineer",
	closedAt,
	answer,
});
const NEWEST = record(12, "answered", LEAD_8.id, "Escalate: keep the old route?", "Yes, keep it for now.", NOW - 60_000);
const OLDER = record(11, "denied", LEAD_7.id, "Escalate: force push the branch?", "Nothing was sent.", NOW - 3_600_000);

const GLOBALS = ["document", "location", "history", "sessionStorage", "localStorage", "fetch", "addEventListener", "window"] as const;
const holder = globalThis as Record<string, unknown>;
const saved = new Map<string, PropertyDescriptor | undefined>();

let doc: FakeDocument;
let records: object[];
/** What `GET /api/items/closed` does: answers the records, fails with 500, or never answers. */
let listing: "ok" | "fails" | "hangs";
let attention: object[];

function stub(name: (typeof GLOBALS)[number], value: unknown): void {
	if (!saved.has(name)) saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
	Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

const storage = (initial: Record<string, string> = {}) => {
	const items = new Map(Object.entries(initial));
	return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
};

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
	doc = new FakeDocument([...idsOf(HTML)]);
	(doc.getElementById("centre") as FakeElement).style.setProperty = () => {};
	records = [NEWEST, OLDER];
	listing = "ok";
	attention = [];
	const location = { hash: "", pathname: "/", reload() {} };
	stub("document", doc);
	stub("location", location);
	stub("history", { replaceState: (_data: unknown, _title: string, url: string) => void (location.hash = url.includes("#") ? url.slice(url.indexOf("#")) : "") });
	stub("sessionStorage", storage({ "priority.pageToken": "token-1" }));
	stub("localStorage", storage());
	stub("addEventListener", () => {});
	stub("window", { addEventListener: () => {} });
	stub("fetch", async (path: string) => {
		if (path !== "/api/items/closed") {
			return { ok: path === "/api/state", status: path === "/api/state" ? 200 : 404, json: async () => ({ messages: [], teamLeads: [LEAD_7, LEAD_8], attention }) };
		}
		if (listing === "hangs") return Promise.withResolvers<never>().promise;
		return { ok: listing === "ok", status: listing === "ok" ? 200 : 500, json: async () => records };
	});
});

afterEach(() => {
	vi.useRealTimers();
	vi.resetModules();
	for (const [name, descriptor] of saved) {
		if (descriptor === undefined) delete holder[name];
		else Object.defineProperty(globalThis, name, descriptor);
	}
	saved.clear();
});

async function flush(): Promise<void> {
	for (let round = 0; round < 5; round++) {
		for (let turn = 0; turn < 10; turn++) await Promise.resolve();
		const { promise, resolve } = Promise.withResolvers<void>();
		setImmediate(resolve);
		await promise;
	}
}

async function openPage(): Promise<void> {
	vi.resetModules();
	await import("./page_view.js");
	await flush();
}

/** One more poll of the state. */
async function poll(): Promise<void> {
	await vi.advanceTimersByTimeAsync(2_100);
	await flush();
}

/** The host element of the closed list. */
function area(): FakeElement {
	const found = doc.getElementById("closed-items");
	expect(found, "index.html holds #closed-items").not.toBeNull();
	return found!;
}

function summary(): FakeElement {
	const found = area().querySelector("summary");
	expect(found, "the closed list has a summary").not.toBeNull();
	return found!;
}

const details = () => area().querySelector("details") as (FakeElement & { open?: boolean }) | null;
const rows = () => area().querySelectorAll("li");

/** A press on the summary, as a browser does it: the click, and, unless the page did it itself, the details opens or closes and says so. */
async function pressSummary(): Promise<void> {
	const before = details()?.open === true;
	summary().click();
	const box = details();
	if (box !== null && (box.open === true) === before) {
		box.open = !before;
		box.dispatchEvent({ type: "toggle" });
	}
	await flush();
}

describe("the closed items of the page", () => {
	it("holds its place in the pane of the items", async () => {
		const pane = HTML.slice(HTML.indexOf('id="since-you-last-looked"'), HTML.indexOf('id="grab-bar"'));
		expect(pane).toContain('id="closed-items"');
	});

	it("is closed at first, with the count of every team lead in its label", async () => {
		await openPage();
		expect(summary()?.textContent).toContain("Closed items (2)");
		expect(details()?.open === true).toBe(false);
	});

	it("shows each record newest first with its reason, number, text, answer, and time, also of another team lead", async () => {
		await openPage();
		await pressSummary();
		expect(rows()).toHaveLength(2);
		for (const [at, expected] of [NEWEST, OLDER].entries()) {
			const shown = rows()[at]!.textContent;
			for (const part of [expected.reason, `#${expected.item.number}`, expected.item.text, expected.answer, clock(expected.closedAt)]) expect(shown).toContain(part);
		}
	});

	it("says that no item is closed yet", async () => {
		records = [];
		await openPage();
		expect(summary()?.textContent).toContain("Closed items (0)");
		await pressSummary();
		expect(area().textContent).toContain("No item is closed yet.");
		expect(rows()).toHaveLength(0);
	});

	it("stays open over a poll, shows a new record, and counts it", async () => {
		await openPage();
		await pressSummary();
		records = [record(13, "overtaken", LEAD_7.id, "Run the lint step.", "A steer reached the lead.", NOW), NEWEST, OLDER];
		await poll();
		expect(details()?.open === true).toBe(true);
		expect(summary().textContent).toContain("Closed items (3)");
		expect(rows()).toHaveLength(3);
		expect(rows()[0]!.textContent).toContain("Run the lint step.");
	});

	it("says that the closed items did not load, and loads them at Retry", async () => {
		listing = "fails";
		await openPage();
		await pressSummary();
		expect(area().textContent).toContain("The closed items did not load.");
		expect(rows()).toHaveLength(0);
		listing = "ok";
		const retry = area().querySelectorAll("button").find((button) => button.textContent === "Retry");
		expect(retry, "a Retry button").toBeDefined();
		retry!.click();
		await flush();
		expect(rows()).toHaveLength(2);
		expect(area().textContent).not.toContain("did not load");
	});

	it("shows a skeleton line while the rows load", async () => {
		listing = "hangs";
		await openPage();
		await pressSummary();
		expect(area().querySelector(".skeleton")).not.toBeNull();
		expect(area().textContent).not.toContain("No item is closed yet.");
	});
});

describe("an item that a fact closes while you type", () => {
	it("keeps the card with your text and says that it closed", async () => {
		attention = [{ actionHash: "ask-13", kind: "question", childId: LEAD_8.id, level: "N1", verdict: "ASK", readingHash: "", text: "Escalate: which store?", reason: "The orchestrator asks you.", number: 13, time: NOW }];
		await openPage();
		// The host counts as up after the first poll ended, so the Answer button is live from the next draw.
		await poll();
		const list = () => doc.getElementById("items") as FakeElement;
		list().querySelectorAll("button").find((button) => button.textContent.startsWith("Answer"))!.click();
		const field = list().querySelector("textarea")!;
		expect(field, "the answer box is open").not.toBeNull();
		field.value = "half an answer";
		field.dispatchEvent({ type: "input" });
		attention = [];
		await poll();
		expect(list().querySelector("textarea")?.value).toBe("half an answer");
		expect(list().textContent).toMatch(/closed/i);
	});

	it("drops a card with no text", async () => {
		attention = [{ actionHash: "ask-14", kind: "question", childId: LEAD_8.id, level: "N1", verdict: "ASK", readingHash: "", text: "Escalate: which branch?", reason: "The orchestrator asks you.", number: 14, time: NOW }];
		await openPage();
		attention = [];
		await poll();
		expect((doc.getElementById("items") as FakeElement).children).toEqual([]);
	});
});
