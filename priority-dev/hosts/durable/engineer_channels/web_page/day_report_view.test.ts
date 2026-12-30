import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDocument, type FakeElement } from "../../test_support/fake_page_document.ts";
import { idsOf } from "../../test_support/web_channel_modules.ts";

// Slice 23: the Day report tab (interaction design 3 and 4, mockups/day-report.html). The entry script `page_view.js` runs on a fake document.
// The pinned structure: the tab `#view-tab-dayreport` shows `#day-view`, which holds the seven day buttons in `#day-list` and the report in
// `#day-report`. The view reads `GET /api/day/<date>` once for each day, and it never polls.

const PAGE_DIR = import.meta.dirname;
const HTML = readFileSync(join(PAGE_DIR, "index.html"), "utf8");
const NOW = new Date();
const daysAgo = (days: number) => new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - days, 7, 0);
const dayOf = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const TODAY = dayOf(daysAgo(0));
const YESTERDAY = dayOf(daysAgo(1));
const EMPTY = { ran: [], needsYou: [], reportedDone: [], sentWithoutYou: [], yourDecisions: [], heldBack: [], stillOpen: [] };
const HOSTILE = '<img src=x onerror="alert(1)">';
/** The ids that `index.html` draws hidden, such as the gate of a refused token. */
const HIDDEN = [...HTML.matchAll(/<\w+\b[^>]*>/g)].map((tag) => tag[0]).filter((tag) => /\shidden(\s|>|=)/.test(tag)).flatMap((tag) => /\sid\s*=\s*["']([\w-]+)["']/.exec(tag)?.[1] ?? []);

const line = (text: string, extra: object = {}) => ({ at: daysAgo(0).getTime(), text, ...extra });
const report = (date: string, extra: object = {}) => ({
	date,
	from: daysAgo(1).getTime(),
	to: daysAgo(0).getTime(),
	sections: {
		...EMPTY,
		needsYou: [line("#14, tl-3: git push --force", { link: { kind: "item", childId: "team-lead-3", number: 14 } })],
		sentWithoutYou: [line(HOSTILE, { sub: "Rule orchestrator-reply.", warn: "Lost at a restart. It can be sent again.", link: { kind: "steer", childId: "team-lead-1" } })],
	},
	counts: { escalations: 0, blockedSteers: 1 },
	unread: [],
	tone: "busy",
	...extra,
});

const GLOBALS = ["document", "location", "history", "sessionStorage", "localStorage", "fetch", "addEventListener", "window"] as const;
const holder = globalThis as Record<string, unknown>;
const saved = new Map<string, PropertyDescriptor | undefined>();

let doc: FakeDocument;
/** What `GET /api/day/<date>` answers for each date: a body, or a status. A date with no entry answers 404. */
let days: Map<string, object | number>;
let asked: string[];
let location: { hash: string; pathname: string; reload(): void };

function stub(name: (typeof GLOBALS)[number], value: unknown): void {
	if (!saved.has(name)) saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
	Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

const storage = (initial: Record<string, string> = {}) => {
	const items = new Map(Object.entries(initial));
	return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
};

async function answer(path: string): Promise<object> {
	const date = /^\/api\/day\/(.+)$/.exec(path)?.[1];
	if (date === undefined) return { ok: path === "/api/state", status: path === "/api/state" ? 200 : 404, json: async () => ({ messages: [], teamLeads: [], attention: [] }) };
	asked.push(date);
	const found = days.get(date) ?? 404;
	const status = typeof found === "number" ? found : 200;
	return { ok: status === 200, status, json: async () => found };
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
	doc = new FakeDocument([...idsOf(HTML)]);
	(doc.getElementById("centre") as FakeElement).style.setProperty = () => {};
	for (const id of HIDDEN) (doc.getElementById(id) as FakeElement).hidden = true;
	days = new Map<string, object | number>([
		[TODAY, { report: report(TODAY), sent: null }],
		[YESTERDAY, { report: report(YESTERDAY), sent: daysAgo(1).getTime() }],
	]);
	asked = [];
	location = { hash: "#tl=team-lead-3", pathname: "/", reload() {} };
	stub("document", doc);
	stub("location", location);
	stub("history", { replaceState: (_data: unknown, _title: string, url: string) => void (location.hash = url.includes("#") ? url.slice(url.indexOf("#")) : "") });
	stub("sessionStorage", storage({ "priority.pageToken": "token-1" }));
	stub("localStorage", storage());
	stub("addEventListener", () => {});
	stub("window", { addEventListener: () => {} });
	stub("fetch", answer);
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

const byId = (id: string) => {
	const found = doc.getElementById(id);
	expect(found, `the page must hold #${id}`).not.toBeNull();
	return found as FakeElement;
};
const shown = () => byId("day-report");
const dayButtons = () => byId("day-list").querySelectorAll("button");
const buttonNamed = (text: string) => shown().querySelectorAll("button").find((button) => button.textContent.trim() === text);

async function openTab(): Promise<void> {
	// Dynamic on purpose: the entry script runs once for each fresh module registry, after the globals are stubbed.
	await import(/* @vite-ignore */ "./page_view.js");
	await flush();
	byId("view-tab-dayreport").click();
	await flush();
}

async function openDay(index: number): Promise<void> {
	dayButtons()[index]?.click();
	await flush();
}

describe("the Day report tab", () => {
	it("shows today and six prior days, today selected, with each day's Telegram state", async () => {
		await openTab();
		expect(byId("day-view").hidden).toBe(false);
		expect(byId("page-main").hidden).toBe(true);
		const [today, yesterday, older] = dayButtons();
		expect(dayButtons()).toHaveLength(7);
		expect(today?.textContent).toContain("so far today");
		expect(today?.getAttribute("aria-current")).toBe("true");
		expect(yesterday?.textContent).toContain("sent 07:00");
		expect(older?.textContent).toContain("not sent");
	});

	it("shows the sections in order, with counts, lines, and the empty words", async () => {
		await openTab();
		const headings = shown().querySelectorAll("h2").map((heading) => heading.textContent);
		expect(headings).toEqual(["Waits for you (1)", "Sent without you (1)", "Held back (0)", "Reported done, not checked (0)", "Your decisions (0)", "Still open (0)", "What ran (0)"]);
		const text = shown().textContent;
		for (const part of ["#14, tl-3: git push --force", "Nothing was held back.", "No job is open.", "Not sent to Telegram yet.", "No model wrote it.", "Lost at a restart."]) expect(text).toContain(part);
	});

	it("shows the record text as text and links each line to its record", async () => {
		await openTab();
		expect(shown().textContent).toContain(HOSTILE);
		expect(shown().querySelectorAll("img")).toEqual([]);
		const links = shown().querySelectorAll("a").map((link) => [link.textContent, link.getAttribute("href")]);
		expect(links).toEqual([["item #14", "#tl=team-lead-3"], ["steer", "#conv=team-lead-1"]]);
	});

	it("names each unread source in an alert, and never calls that report quiet", async () => {
		days.set(TODAY, { report: report(TODAY, { sections: EMPTY, unread: [{ source: "open items", cause: "disk read failed" }], tone: "partial" }), sent: null });
		await openTab();
		const alert = shown().querySelector('[role="alert"]');
		expect(alert?.textContent).toContain("1 source could not be read.");
		expect(alert?.textContent).toContain("open items: disk read failed");
		expect(shown().textContent).not.toContain("quiet day");
	});

	it("says that a quiet day is quiet", async () => {
		days.set(TODAY, { report: report(TODAY, { sections: EMPTY, tone: "quiet" }), sent: null });
		await openTab();
		expect(shown().textContent).toContain("A quiet day. All sources were read.");
	});

	it("opens a past day with its send time and no Read again button", async () => {
		await openTab();
		expect(buttonNamed("Read again")).toBeDefined();
		await openDay(1);
		expect(shown().textContent).toContain("Sent to Telegram at 07:00.");
		expect(buttonNamed("Read again")).toBeUndefined();
		expect(dayButtons()[1]?.getAttribute("aria-current")).toBe("true");
	});

	it("says that a day has no report", async () => {
		await openTab();
		await openDay(2);
		expect(shown().textContent).toContain("No report for this day.");
	});

	it("says that the report did not load, and reads it again on Retry", async () => {
		days.set(TODAY, 500);
		await openTab();
		expect(shown().textContent).toContain("The report did not load.");
		days.set(TODAY, { report: report(TODAY), sent: null });
		buttonNamed("Retry")?.click();
		await flush();
		expect(shown().textContent).toContain("git push --force");
	});

	it("reads today again only on Read again, and never polls", async () => {
		await openTab();
		const todayReads = () => asked.filter((date) => date === TODAY).length;
		const before = todayReads();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(todayReads()).toBe(before);
		buttonNamed("Read again")?.click();
		await flush();
		expect(todayReads()).toBe(before + 1);
	});

	it("leaves the team lead fragment, and #work brings the Work view back", async () => {
		const listeners: (() => void)[] = [];
		stub("addEventListener", (type: string, listener: () => void) => void (type === "hashchange" && listeners.push(listener)));
		await openTab();
		expect(location.hash).toBe("");
		location.hash = "#work";
		for (const listener of listeners) listener();
		await flush();
		expect(byId("page-main").hidden).toBe(false);
		expect(byId("day-view").hidden).toBe(true);
	});
});
