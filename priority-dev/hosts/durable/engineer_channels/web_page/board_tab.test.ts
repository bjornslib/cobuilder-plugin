import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { boardScene, LEAD as AUTHOR } from "../../test_support/board_page_scene.ts";
import { FakeDocument, type FakeElement } from "../../test_support/fake_page_document.ts";
import { idsOf, type WebPageState } from "../../test_support/web_channel_modules.ts";

// Slice 23, the Board tab in the entry script of the page, `page_view.js`. A click on `#view-tab-board` shows `#board-view`, hides the other views and sets
// the fragment `#board`. The fragment opens the tab at load and on `hashchange`, and the choice of a team lead does not overwrite it.

const PAGE_DIR = import.meta.dirname;
const HTML = readFileSync(join(PAGE_DIR, "index.html"), "utf8");
const ALL_IDS = [...idsOf(HTML)];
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

const board = boardScene();
board.thread("t7", "e7", AUTHOR, "E7-BLOCKER: the fixture is missing");

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
	doc = new FakeDocument(ALL_IDS);
	for (const id of hiddenInHtml()) (doc.getElementById(id) as FakeElement).hidden = true;
	(doc.getElementById("centre") as FakeElement).style.setProperty = () => {};
	hashListeners = [];
	requests = [];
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
		const state: WebPageState = { messages: [], teamLeads: [LEAD], attention: [] };
		if (url.pathname === "/api/state") return { ok: true, status: 200, json: async () => state };
		if (url.pathname === "/api/conversations") return { ok: true, status: 200, json: async () => LIST };
		if (url.pathname.startsWith("/api/conversation/")) {
			const id = decodeURIComponent(url.pathname.slice("/api/conversation/".length));
			return { ok: true, status: 200, json: async () => ({ entries: entries(id).filter((found) => found.n > Number(url.searchParams.get("after") ?? 0)) }) };
		}
		if (url.pathname.startsWith("/api/board")) return { ok: true, status: 200, json: async () => board.get(path) };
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

const views = () => ["page-main", "conv-view", "board-view"].filter((id) => !el(id).hidden);
const threads = () => el("thread-list").querySelectorAll(".thread").map((row) => row.dataset.id);
async function changeHash(hash: string): Promise<void> {
	location.hash = hash;
	for (const listener of hashListeners) listener({ type: "hashchange" });
	await flush();
}

describe("the Board tab", () => {
	it("reads the board on every tab, so the tab count stays current, and shows the work view at load", async () => {
		await openPage();
		expect(pathsOf()).toContain("/api/board");
		expect(views()).toEqual(["page-main"]);
	});

	it("opens on a click with the page token, and sets the fragment #board", async () => {
		await openPage();
		el("view-tab-board").click();
		await flush();
		expect(views()).toEqual(["board-view"]);
		expect(el("view-tab-board").getAttribute("aria-pressed")).toBe("true");
		expect(el("view-tab-work").getAttribute("aria-pressed")).toBe("false");
		expect(location.hash).toBe("#board");
		expect(threads()).toEqual(["t7"]);
		expect(requests.filter((request) => request.path.startsWith("/api/board")).every((request) => request.authorization === "Bearer token-1")).toBe(true);
	});

	it("gives way to the Work and the Conversations tabs, which still work", async () => {
		await openPage();
		el("view-tab-board").click();
		await flush();
		el("view-tab-conversations").click();
		await flush();
		expect(views()).toEqual(["conv-view"]);
		expect(el("view-tab-board").getAttribute("aria-pressed")).toBe("false");
		el("view-tab-board").click();
		await flush();
		el("view-tab-work").click();
		await flush();
		expect(views()).toEqual(["page-main"]);
	});

	it("opens at load on #board, and keeps the fragment when the page selects a team lead", async () => {
		location.hash = "#board";
		await openPage();
		expect(views()).toEqual(["board-view"]);
		expect(el("lead-list").textContent).toContain(LEAD.id);
		expect(location.hash).toBe("#board");
	});

	it("opens at load on the thread of #board&thread=<id>", async () => {
		location.hash = "#board&thread=t7";
		await openPage();
		expect(views()).toEqual(["board-view"]);
		expect(el("board-reader").hidden).toBe(false);
		expect(el("posts").querySelectorAll(".post")).toHaveLength(1);
		expect(location.hash).toBe("#board&thread=t7");
	});

	it("opens when the fragment changes after load", async () => {
		await openPage();
		await changeHash("#board");
		expect(views()).toEqual(["board-view"]);
	});
});
