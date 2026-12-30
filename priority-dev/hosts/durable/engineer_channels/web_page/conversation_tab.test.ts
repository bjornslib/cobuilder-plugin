import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDocument, type FakeElement } from "../../test_support/fake_page_document.ts";
import { idsOf, type WebPageState } from "../../test_support/web_channel_modules.ts";

// Slice 25, the conversation tab in the entry script of the page, `page_view.js`, on a fake document with stubbed browser globals (the stubs of
// page_view.test.ts). The tab has two buttons, `#view-tab-work` and `#view-tab-conversations`. A click on the second shows `#conv-view` and hides
// `#page-main`, and a click on the first does the reverse. The tab reads the conversations only when it opens. The URL fragment `#conv=<id>&entry=<n>` opens the
// tab at load, and again on `hashchange`, on that entry. The page reads through the same Bearer token as `/api/state`.

const PAGE_DIR = import.meta.dirname;
const HTML = readFileSync(join(PAGE_DIR, "index.html"), "utf8");
const ALL_IDS = [...idsOf(HTML)];
const TAB_IDS = ["view-tab-work", "view-tab-conversations", "conv-view", "conv-list", "conv-kinds", "conv-entries", "conv-check"];
const NOW = 1_765_700_000_000;
const LEAD = { id: "team-lead-7", task: "Fix the reader queue", status: "working", lastActivity: NOW, openItems: 0 };
const LIST = [
	{ id: "1", kind: "orchestrator", title: "Orchestrator", entries: 3 },
	{ id: LEAD.id, kind: "team-lead", title: LEAD.task, entries: 3 },
];
const entries = (id: string) => [1, 2, 3].map((n) => ({ n, kind: n === 1 ? "gate" : "attention", text: `${id} entry ${n}`, time: NOW + n }));

type Listener = (event: object) => void;
const GLOBALS = ["document", "location", "history", "sessionStorage", "localStorage", "fetch", "addEventListener", "window"] as const;
const holder = globalThis as Record<string, unknown>;
const saved = new Map<string, PropertyDescriptor | undefined>();

let doc: FakeDocument;
let location: { hash: string; pathname: string; reload(): void };
let hashListeners: Listener[];
let requests: { path: string; authorization: string | undefined }[];
let leads: (typeof LEAD)[];

function stub(name: (typeof GLOBALS)[number], value: unknown): void {
	if (!saved.has(name)) saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
	Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

const storage = (initial: Record<string, string> = {}) => {
	const items = new Map(Object.entries(initial));
	return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
};

/** The tags of index.html that carry the attribute `hidden`: a browser hides those elements before any script runs. */
const hiddenInHtml = (): string[] => [...HTML.matchAll(/<\w+\b[^>]*>/g)].map((tag) => tag[0]).filter((tag) => /\shidden(\s|>|=)/.test(tag)).flatMap((tag) => /\sid\s*=\s*["']([\w-]+)["']/.exec(tag)?.[1] ?? []);

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
	doc = new FakeDocument(ALL_IDS);
	for (const id of hiddenInHtml()) (doc.getElementById(id) as FakeElement).hidden = true;
	(doc.getElementById("centre") as FakeElement).style.setProperty = () => {};
	hashListeners = [];
	requests = [];
	leads = [LEAD];
	const record = (type: string, listener: Listener) => {
		if (type === "hashchange") hashListeners.push(listener);
	};
	doc.addEventListener = record as typeof doc.addEventListener;
	location = { hash: "", pathname: "/", reload() {} };
	stub("document", doc);
	stub("location", location);
	stub("history", { replaceState: (_data: unknown, _title: string, url: string) => void (location.hash = url.includes("#") ? url.slice(url.indexOf("#")) : "") });
	stub("sessionStorage", storage({ "priority.pageToken": "token-1" }));
	stub("localStorage", storage());
	stub("addEventListener", record);
	stub("window", { addEventListener: record });
	stub("fetch", async (path: string, init?: { headers?: Record<string, string> }) => {
		requests.push({ path, authorization: init?.headers?.authorization });
		const url = new URL(path, "http://page");
		const state: WebPageState = { messages: [], teamLeads: leads, attention: [] };
		if (url.pathname === "/api/state") return { ok: true, status: 200, json: async () => state };
		if (url.pathname === "/api/conversations") return { ok: true, status: 200, json: async () => LIST };
		if (url.pathname.startsWith("/api/conversation/")) {
			const id = decodeURIComponent(url.pathname.slice("/api/conversation/".length));
			return { ok: true, status: 200, json: async () => ({ entries: entries(id).filter((found) => found.n > Number(url.searchParams.get("after") ?? 0)) }) };
		}
		return { ok: false, status: 404, json: async () => ({}) };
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
	for (let round = 0; round < 3; round++) {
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

function el(id: string): FakeElement {
	const found = doc.getElementById(id);
	expect(found, `the page has an element with id "${id}"`).not.toBeNull();
	return found as FakeElement;
}
const pathsOf = () => requests.map((request) => new URL(request.path, "http://page").pathname);
const marked = () => el("conv-entries").querySelectorAll('[aria-current="true"]').map((row) => row.dataset.entry);

describe("index.html", () => {
	it("holds the tab buttons and the four elements of the conversation view, hidden until the tab opens", () => {
		for (const id of TAB_IDS) expect(ALL_IDS, `the page has an element with id "${id}"`).toContain(id);
		expect(hiddenInHtml()).toContain("conv-view");
		expect(hiddenInHtml()).not.toContain("page-main");
	});
});

describe("the tab", () => {
	it("shows the work view at load, and reads no conversation before the tab opens", async () => {
		await openPage();
		expect(el("conv-view").hidden).toBe(true);
		expect(el("page-main").hidden).toBe(false);
		expect(pathsOf()).not.toContain("/api/conversations");
	});

	it("opens on a click: shows the conversation view, hides the work view, and lists the conversations with the page token", async () => {
		await openPage();
		el("view-tab-conversations").click();
		await flush();
		expect(el("conv-view").hidden).toBe(false);
		expect(el("page-main").hidden).toBe(true);
		const read = requests.filter((request) => new URL(request.path, "http://page").pathname === "/api/conversations");
		expect(read.length).toBeGreaterThan(0);
		expect(read.every((request) => request.authorization === "Bearer token-1")).toBe(true);
		expect(el("conv-list").querySelectorAll("[data-conv]").map((row) => row.dataset.conv)).toEqual(["1", LEAD.id]);
		expect(el("conv-entries").querySelectorAll("[data-entry]")).toHaveLength(3);
	});

	it("goes back to the work view on a click on its tab", async () => {
		await openPage();
		el("view-tab-conversations").click();
		await flush();
		el("view-tab-work").click();
		await flush();
		expect(el("conv-view").hidden).toBe(true);
		expect(el("page-main").hidden).toBe(false);
	});
});

describe("the link #conv=<id>&entry=<n>", () => {
	it("opens the tab at load on that conversation and that entry", async () => {
		location.hash = `#conv=${LEAD.id}&entry=2`;
		await openPage();
		expect(el("conv-view").hidden).toBe(false);
		expect(el("page-main").hidden).toBe(true);
		expect(pathsOf()).toContain(`/api/conversation/${LEAD.id}`);
		expect(marked()).toEqual(["2"]);
		expect(el("conv-entries").querySelectorAll("[data-entry]").map((row) => row.textContent.includes(`${LEAD.id} entry`))).toEqual([true, true, true]);
	});

	it("opens the entry when the fragment changes after load, with no click", async () => {
		await openPage();
		expect(hashListeners.length).toBeGreaterThan(0);
		location.hash = "#conv=1&entry=3";
		for (const listener of hashListeners) listener({ type: "hashchange" });
		await flush();
		expect(el("conv-view").hidden).toBe(false);
		expect(marked()).toEqual(["3"]);
	});
});

// openrig-borrowings slice 25. Under the selected team lead row, `#lead-list` holds one `button.open-session`, "Open the session of <id>". The fragment
// `#conv=<id>&src=own&entry=<n>` names an entry of the own session, and `#conv=<id>&entry=<n>` stays an entry of the orchestrator entries.
const openSession = () => el("lead-list").querySelectorAll("button.open-session");
const ownAsked = () => requests.map((request) => new URL(request.path, "http://page")).filter((url) => url.pathname === `/api/conversation/${LEAD.id}`).map((url) => url.searchParams.get("src"));
const pressed = () => el("conv-source").querySelectorAll('button[aria-pressed="true"]').map((button) => button.dataset.source);

describe("Open the session", () => {
	it("opens the own session of the selected lead", async () => {
		await openPage();
		expect(openSession().map((button) => button.textContent)).toEqual([`Open the session of ${LEAD.id}`]);
		openSession()[0]?.click();
		await flush();
		expect(el("conv-view").hidden).toBe(false);
		expect(el("page-main").hidden).toBe(true);
		expect(ownAsked().at(-1)).toBe("own");
		expect(pressed()).toEqual(["own"]);
		expect(el("conv-list").querySelector('[aria-current="true"]')?.dataset.conv).toBe(LEAD.id);
	});

	it("is not there with no team lead", async () => {
		leads = [];
		await openPage();
		expect(openSession()).toHaveLength(0);
	});

	it("names the lead that is selected, under one row only", async () => {
		leads = [LEAD, { ...LEAD, id: "team-lead-8" }];
		await openPage();
		expect(openSession()).toHaveLength(1);
		el("lead-list").querySelectorAll("button").find((row) => row.textContent.startsWith("team-lead-8"))?.click();
		await flush();
		expect(openSession().map((button) => button.textContent)).toEqual(["Open the session of team-lead-8"]);
	});
});

describe("the link of an entry of an own session", () => {
	it("opens the own session on that entry, at load and after a change of the fragment", async () => {
		location.hash = `#conv=${LEAD.id}&src=own&entry=2`;
		await openPage();
		expect(pressed()).toEqual(["own"]);
		expect(ownAsked().at(-1)).toBe("own");
		expect(marked()).toEqual(["2"]);
		location.hash = `#conv=${LEAD.id}&src=own&entry=3`;
		for (const listener of hashListeners) listener({ type: "hashchange" });
		await flush();
		expect(marked()).toEqual(["3"]);
	});

	it("leaves a link with no src on the orchestrator entries, whose numbers it names", async () => {
		location.hash = `#conv=${LEAD.id}&entry=2`;
		await openPage();
		expect(pressed()).toEqual(["orchestrator"]);
		expect(ownAsked().at(-1)).toBeNull();
		expect(marked()).toEqual(["2"]);
	});
});
