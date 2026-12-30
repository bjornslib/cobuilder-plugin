import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDocument, type FakeElement } from "../../test_support/fake_page_document.ts";
import { idsOf, type WebPageState } from "../../test_support/web_channel_modules.ts";

// Slice 22, live run follow-up (goal-run-record.md, "What failed or was wrong"). The entry script of the page, `page_view.js`, runs on a fake document
// with stubbed browser globals: the location, the history, the two storages, `fetch` for GET /api/state, and a recorder for `hashchange` listeners.
// The tests read structure only: the row of the selected team lead carries `aria-current="true"`, and the list of the chat holds a skeleton or not.

const PAGE_DIR = import.meta.dirname;
const NOW = 1_765_700_000_000;
const ALL_IDS = [...idsOf(readFileSync(join(PAGE_DIR, "index.html"), "utf8"))];
const LEAD_7 = { id: "team-lead-7", task: "Fix the reader queue", status: "working", lastActivity: NOW - 5_000, openItems: 0 };
/** The team lead that the page selects first: the most open items (P5). */
const LEAD_8 = { id: "team-lead-8", task: "Fix the writer queue", status: "working", lastActivity: NOW, openItems: 1 };

type Listener = (event: object) => void;
const GLOBALS = ["document", "location", "history", "sessionStorage", "localStorage", "fetch", "addEventListener", "window"] as const;
const holder = globalThis as Record<string, unknown>;
const saved = new Map<string, PropertyDescriptor | undefined>();

let doc: FakeDocument;
let location: { hash: string; pathname: string; reload(): void };
let hashListeners: Listener[];
let state: WebPageState;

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
	doc = new FakeDocument(ALL_IDS);
	// index.html holds loading skeletons in the lists, and the page draws them over on the first state.
	for (const id of ["messages", "lead-list"]) {
		for (let at = 0; at < 2; at++) {
			const skeleton = doc.createElement("div");
			skeleton.className = "skeleton";
			(doc.getElementById(id) as FakeElement).append(skeleton);
		}
	}
	// The fake element has no CSS style object with setProperty, and the split of the centre sets one.
	(doc.getElementById("centre") as FakeElement).style.setProperty = () => {};
	hashListeners = [];
	const record = (type: string, listener: Listener) => {
		if (type === "hashchange") hashListeners.push(listener);
	};
	doc.addEventListener = record as typeof doc.addEventListener;
	location = { hash: "", pathname: "/", reload() {} };
	state = { messages: [], teamLeads: [LEAD_7, LEAD_8], attention: [] };
	stub("document", doc);
	stub("location", location);
	// A browser changes the fragment on replaceState, and fires no hashchange for it.
	stub("history", {
		replaceState: (_data: unknown, _title: string, url: string) => {
			location.hash = url.includes("#") ? url.slice(url.indexOf("#")) : "";
		},
	});
	stub("sessionStorage", storage({ "priority.pageToken": "token-1" }));
	stub("localStorage", storage());
	stub("addEventListener", record);
	stub("window", { addEventListener: record });
	stub("fetch", async (path: string) => ({ ok: path === "/api/state", status: 200, json: async () => state }));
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

/** Let the first read of the state settle, and the page draw it. */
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

const selectedRow = () => (doc.getElementById("lead-list") as FakeElement).querySelector('[aria-current="true"]');
const names = (row: FakeElement | null, lead: { id: string }) => row?.textContent.includes(lead.id) === true;

describe("the team lead that the URL hash names", () => {
	it("selects the team lead with the most open items when the hash names none", async () => {
		await openPage();
		expect(names(selectedRow(), LEAD_8)).toBe(true);
	});

	it("selects the team lead that #tl=<id> names at load", async () => {
		location.hash = `#tl=${LEAD_7.id}`;
		await openPage();
		expect(names(selectedRow(), LEAD_7)).toBe(true);
	});

	it("listens for hashchange", async () => {
		await openPage();
		expect(hashListeners.length).toBeGreaterThan(0);
	});

	it("selects the team lead that the hash names when the hash changes after load, with no new state and no click", async () => {
		await openPage();
		expect(names(selectedRow(), LEAD_8)).toBe(true);
		location.hash = `#tl=${LEAD_7.id}`;
		for (const listener of hashListeners) listener({ type: "hashchange" });
		expect(names(selectedRow(), LEAD_7)).toBe(true);
		expect(names(selectedRow(), LEAD_8)).toBe(false);
	});
});

describe("the chat pane before the first team lead exists", () => {
	it("shows no loading skeleton after the first state arrives, and shows an empty state in its place", async () => {
		state = { messages: [], teamLeads: [], attention: [] };
		await openPage();
		const messages = doc.getElementById("messages") as FakeElement;
		expect(messages.querySelector(".skeleton")).toBeNull();
		expect(messages.children.length).toBeGreaterThan(0);
	});
});

describe("the open items of every team lead", () => {
	const item = (actionHash: string, number: number, childId?: string) => ({ kind: "question", ...(childId === undefined ? {} : { childId }), level: "N1", verdict: "ASK", ruleId: "escalation", actionHash, readingHash: "", text: `Escalate: question-${actionHash}`, reason: "The orchestrator asks you.", number, time: NOW + number });
	const cards = () => (doc.getElementById("items") as FakeElement).querySelectorAll(".item");

	it.each([LEAD_7, LEAD_8])("shows each one while $id is selected, its own first, and names the team lead on the card", async (selected) => {
		location.hash = `#tl=${selected.id}`;
		state = { messages: [], teamLeads: [LEAD_7, LEAD_8], attention: [item("seven", 1, LEAD_7.id), item("eight", 2, LEAD_8.id), item("none", 3)] as never };
		await openPage();
		const drawn = cards();
		expect(drawn).toHaveLength(3);
		expect(drawn[0]!.textContent).toContain(`question-${selected === LEAD_7 ? "seven" : "eight"}`);
		for (const [text, lead] of [["question-seven", LEAD_7.id], ["question-eight", LEAD_8.id]] as const) {
			const card = drawn.find((found) => found.textContent.includes(text))!;
			expect(card.querySelector(".head")?.textContent).toContain(lead);
		}
		expect(drawn.find((found) => found.textContent.includes("question-none"))!.querySelector(".head")?.textContent).not.toContain("team-lead");
	});
});

// Slice 11 of openrig-borrowings: a press that the host refuses for good carries its reason, `{ outcome: "error", reason }`, and the card shows it.
describe("a press that the host answers with a reason", () => {
	const ITEM = { childId: LEAD_8.id, level: "N1", verdict: "ASK", ruleId: "no-match", actionHash: "action-old", readingHash: "reading-1", text: "Run the tests again.", reason: "No rule matched.", number: 1, time: NOW };
	const WHY = "This repo job is from before the grant rule. <b>Start a new team lead.</b>";

	it("shows the reason in place of the line of a failed press", async () => {
		state = { messages: [], teamLeads: [LEAD_8], attention: [ITEM] };
		let reply: object = { outcome: "error" };
		stub("fetch", async (path: string) => ({ ok: path === "/api/state" || path === "/api/item", status: 200, json: async () => (path === "/api/item" ? reply : state) }));
		await openPage();
		// The buttons wake at the next read of the state, when the page knows that the host answers.
		await vi.advanceTimersByTimeAsync(10_000);
		await flush();
		const items = doc.getElementById("items") as FakeElement;
		/** Press Allow on the item, and give the error lines of its card. */
		const press = async () => {
			items.querySelector('button[data-press="allow"]')!.click();
			await flush();
			return items.querySelectorAll(".error-line").map((line) => line.textContent);
		};
		const without = await press();
		expect(without).toHaveLength(1);
		reply = { outcome: "error", reason: WHY };
		const withReason = await press();
		expect(withReason).toHaveLength(1);
		expect(withReason[0]).toContain(WHY);
		expect(withReason[0]).not.toContain(without[0]!);
	});
});

// Openrig slice 26: each row shows a true state with its age, one line, context, and cost.
describe("a team lead row", () => {
	const SINCE = NOW - 3_600_000;
	const lead = (id: string, over: object = {}) => ({ id, task: `task of ${id}`, status: "working", since: SINCE, line: "I fixed it.", contextPercent: 42, cost: 0.37, lastActivity: NOW, openItems: 0, ...over });
	const rows = () => (doc.getElementById("lead-list") as FakeElement).querySelectorAll("button.lead");

	async function rowOf(over: object) {
		state = { messages: [], teamLeads: [lead("team-lead-1", over)], attention: [] } as WebPageState;
		await openPage();
		const row = rows()[0]!;
		const text = (selector: string) => row.querySelector(selector)?.textContent ?? `(no ${selector})`;
		return { row, state: text(".state"), line: text(".line"), facts: text(".facts") };
	}

	const at = async () => (await import("./page_dom.js")).clock(SINCE);

	it.each(["stopped", "lost link"])("says %s since its time", async (status) => {
		const row = await rowOf({ status });
		expect(row.state).toContain(`${status} since ${await at()}`);
	});

	it.each(["working", "done"])("says %s with its age", async (status) => {
		const row = await rowOf({ status });
		expect(row.state).toContain(status);
		expect(row.state).toContain(await at());
	});

	it("says unknown, and no time, with no age", async () => {
		const row = await rowOf({ status: "unknown", since: null });
		expect(row.state.trim()).toBe("unknown");
	});

	it("shows the line as text, never as markup", async () => {
		const line = '<img src=x onerror="alert(1)">';
		const row = await rowOf({ line });
		expect(row.line).toBe(line);
		expect(row.row.querySelector("img")).toBeNull();
	});

	it("says that no stop was read yet with no line", async () => {
		expect((await rowOf({ line: undefined })).line).toContain("No stop was read yet.");
	});

	it("shows the context bar with its percentage, and the cost", async () => {
		const row = await rowOf({});
		expect(row.row.querySelector(".meter")).not.toBeNull();
		expect(row.facts).toContain("42%");
		expect(row.facts).toContain("$0.37");
	});

	it.each([["not run yet", "idle"], ["running", "idle"], ["met", "met"], ["not met", "notmet"]])("shows the check state %s of a job with a check", async (check, style) => {
		const row = await rowOf({ check: { state: check, changed: [] } });
		expect(row.row.querySelector(`.check.${style}`)?.textContent).toBe(`Check: ${check}`);
		expect(row.row.textContent).not.toContain("Test files changed");
	});

	it("says that the team lead changed test files", async () => {
		const row = await rowOf({ check: { state: "met", changed: ["sum.test.js"] } });
		expect(row.row.textContent).toContain("Test files changed");
	});

	it("shows no check line for a job with no check", async () => {
		expect((await rowOf({})).row.querySelector(".check")).toBeNull();
	});

	it("says context unknown and cost unknown, with no bar and no 0", async () => {
		const row = await rowOf({ contextPercent: null, cost: null });
		expect(row.facts).toContain("context unknown");
		expect(row.facts).toContain("cost unknown");
		expect(row.facts).not.toMatch(/\d/);
		expect(row.row.querySelector(".meter")).toBeNull();
	});

	it("shows a true 0 as a figure", async () => {
		const row = await rowOf({ contextPercent: 0, cost: 0 });
		expect(row.facts).toContain("0%");
		expect(row.facts).toContain("$0.00");
		expect(row.facts).not.toContain("unknown");
	});

	it("shows the number of open items beside the state, only when it has some", async () => {
		const row = await rowOf({ status: "stopped", openItems: 2 });
		expect(row.row.textContent).toContain("2 need you");
		expect(row.state).toContain("stopped");
	});

	it("orders open items, stopped, working, lost link, unknown, done, then the newest activity", async () => {
		state = {
			messages: [],
			attention: [],
			teamLeads: [
				lead("tl-done", { status: "done" }),
				lead("tl-unknown", { status: "unknown" }),
				lead("tl-lost", { status: "lost link" }),
				lead("tl-working-old", { lastActivity: NOW - 9_000 }),
				lead("tl-working-new"),
				lead("tl-stopped", { status: "stopped", lastActivity: NOW - 99_000 }),
				lead("tl-asks", { status: "done", openItems: 1, lastActivity: NOW - 999_000 }),
			],
		} as WebPageState;
		await openPage();
		const order = rows().map((row) => /task of (tl-[\w-]+)|(tl-[a-z]+(?:-old|-new)?)/.exec(row.textContent)?.[2] ?? row.textContent);
		const ids = ["tl-asks", "tl-stopped", "tl-working-new", "tl-working-old", "tl-lost", "tl-unknown", "tl-done"];
		expect(order.map((found, index) => found.startsWith(ids[index]!))).toEqual(ids.map(() => true));
	});
});
