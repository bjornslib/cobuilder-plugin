import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Board, boardScene, LEAD, ORCH } from "../../test_support/board_page_scene.ts";
import { FakeDocument, type FakeElement } from "../../test_support/fake_page_document.ts";
import { exportOf } from "../../test_support/host_modules.ts";
import { idsOf } from "../../test_support/web_channel_modules.ts";

// Slice 23, the Board tab of the web page. The contract of `board_pane.js`:
//   mountBoardPane({ load })   `load(path)` resolves the parsed JSON of a GET on the host, or null when it failed. The pane adds its `keydown` listener to `document`.
//   pane.show(target?)         opens the tab: shows `#board-view`, reads the board when it has not, and opens `target.thread`.
//   pane.refresh()             one poll: reads `/api/board`, and then the open thread. The page calls it on every tab.
// The marks live in localStorage under `priority.board.seen`: thread id -> posts read. The DOM follows board-view/mockup.html.

type Pane = { show(target?: { thread?: string }): Promise<void>; refresh(): Promise<void> };
type Mount = (deps: { load(path: string): Promise<unknown> }) => Pane;

const HTML = readFileSync(join(import.meta.dirname, "index.html"), "utf8");
const IDS = ["board-view", "channel-list", "board-main", "board-index", "index-title", "index-note", "thread-list", "board-reader", "back", "subject", "posts", "message", "tab-new", "chat-input"];
const SEEN = "priority.board.seen";
const holder = globalThis as Record<string, unknown>;

let doc: FakeDocument;
let board: Board;
let stored: Map<string, string>;
let keydown: ((event: object) => void)[];
let failing: boolean;
let paths: string[];

function stub(name: string, value: unknown): void {
	Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

/** A new page on the same browser storage: what a reload gives. */
function newDocument(): void {
	doc = new FakeDocument(IDS);
	for (const id of ["board-view", "board-reader"]) (doc.getElementById(id) as FakeElement).hidden = true;
	keydown = [];
	doc.addEventListener = ((type: string, listener: (event: object) => void) => {
		if (type === "keydown") keydown.push(listener);
	}) as typeof doc.addEventListener;
	stub("document", doc);
}

beforeEach(() => {
	stored = new Map();
	stub("localStorage", { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value), removeItem: (key: string) => void stored.delete(key) });
	stub("history", { replaceState() {} });
	newDocument();
	failing = false;
	paths = [];
	board = boardScene();
	board.thread("t45", "e45", ORCH, "E45-NOTICE: the routes change.");
	board.thread("t12", "e12", LEAD, "E12-QUESTION: keep 3 retries?");
	board.thread("t7", "e7", LEAD, "E7-BLOCKER: the fixture is missing");
	board.post("t7", ORCH, "E7-REPLY: the file is restored");
});

afterEach(() => {
	for (const name of ["document", "localStorage", "history"]) delete holder[name];
});

async function flush(): Promise<void> {
	for (let turn = 0; turn < 10; turn++) await Promise.resolve();
	const { promise, resolve } = Promise.withResolvers<void>();
	setImmediate(resolve);
	await promise;
}

async function load(path: string): Promise<unknown> {
	paths.push(path);
	return failing ? null : board.get(path);
}

async function shown(target?: { thread?: string }): Promise<Pane> {
	const mount = await exportOf<Mount>("../engineer_channels/web_page/board_pane.js", "mountBoardPane");
	const pane = mount({ load });
	await pane.show(target);
	await flush();
	return pane;
}

async function poll(pane: Pane): Promise<void> {
	await pane.refresh();
	await flush();
}

async function press(key: string, extra: object = {}): Promise<void> {
	expect(keydown.length, "the pane listens for keydown on the document").toBeGreaterThan(0);
	const event = { type: "keydown", key, target: doc.activeElement ?? doc.body, preventDefault() {}, ...extra };
	for (const listener of keydown) listener(event);
	await flush();
}

const el = (id: string) => doc.getElementById(id) as FakeElement;
const rows = () => el("thread-list").querySelectorAll(".thread");
const rowIds = () => rows().map((row) => row.dataset.id);
const row = (id: string) => el("thread-list").querySelector(`[data-id="${id}"]`) as FakeElement;
const cursor = () => rows().filter((found) => found.getAttribute("aria-current") === "true").map((found) => found.dataset.id);
const mark = (id: string) => row(id).querySelector(".mark")?.textContent ?? "";
const posts = () => el("posts").querySelectorAll(".post");
const reading = () => (el("board-reader").hidden ? undefined : rows().find((found) => found.dataset.open === "true")?.dataset.id);
const channels = () => el("channel-list").querySelectorAll(".chan");
const channel = () => channels().find((found) => found.getAttribute("aria-current") === "true")?.textContent;

describe("index.html", () => {
	it("holds the Board tab and the elements of the board view, hidden until the tab opens", () => {
		const ids = idsOf(HTML);
		for (const id of ["view-tab-board", ...IDS]) expect([...ids], `the page has an element with id "${id}"`).toContain(id);
		for (const id of ["board-view", "board-reader"]) expect(HTML).toMatch(new RegExp(`<\\w+[^>]*id="${id}"[^>]*\\shidden[\\s>]`));
	});
});

describe("the index", () => {
	it("lists the threads newest first, each with channel, author, replies and last line", async () => {
		await shown();
		expect(el("board-view").hidden).toBe(false);
		expect(rowIds()).toEqual(["t7", "t12", "t45"]);
		const text = row("t7").textContent;
		for (const part of ["#e7", "lead efb2", "E7-BLOCKER: the fixture is missing", "1"]) expect(text).toContain(part);
		expect(row("t7").querySelector(".replies")?.textContent).toBe("1");
		expect(row("t7").querySelector(".last")?.textContent).toBe("↳ orchestrator: E7-REPLY: the file is restored");
		expect(cursor()).toEqual(["t7"]);
		expect(reading()).toBeUndefined();
	});

	it('says "no answer" for a blocker or question with no reply, and nothing for a notice', async () => {
		await shown();
		expect(row("t12").querySelector(".last")?.textContent).toBe("no answer");
		expect(row("t45").querySelector(".last")).toBeNull();
	});

	it("lists all and then each channel in natural order", async () => {
		await shown();
		expect(channels().map((found) => /all|#e\d+/.exec(found.textContent)?.[0])).toEqual(["all", "#e7", "#e12", "#e45"]);
		channels()[2]?.click();
		await flush();
		expect(rowIds()).toEqual(["t12"]);
	});

	it("says that there are no messages yet when the board is empty", async () => {
		board = boardScene();
		await shown();
		expect(el("thread-list").textContent).toContain("No messages yet");
	});
});

describe("reading a thread", () => {
	it("opens on a click, with the posts oldest first and the orchestrator set apart", async () => {
		await shown();
		row("t7").click();
		await flush();
		expect(paths).toContain("/api/board/thread/t7");
		expect(reading()).toBe("t7");
		expect(posts().map((post) => post.classList.contains("orch"))).toEqual([false, true]);
		expect(posts()[0]?.textContent).toContain("Build the CSV import");
		expect(posts()[1]?.textContent).toContain("the file is restored");
	});

	it("opens the thread that show() names", async () => {
		await shown({ thread: "t12" });
		expect(reading()).toBe("t12");
		expect(posts()).toHaveLength(1);
	});

	it("shows post text as text, never as HTML", async () => {
		const hostile = '<img src=x onerror="alert(1)"> [redacted]';
		board.post("t7", ORCH, hostile);
		await shown({ thread: "t7" });
		expect(posts()[2]?.textContent).toContain(hostile);
		expect(doc.querySelectorAll("img")).toHaveLength(0);
	});

	it("closes the reader when the open thread leaves the board", async () => {
		const pane = await shown({ thread: "t7" });
		board.remove("t7");
		await poll(pane);
		expect(el("board-reader").hidden).toBe(true);
	});
});

describe("the keys", () => {
	it("moves with j and k, opens with Enter, and goes back with Esc to the same row", async () => {
		await shown();
		await press("j");
		await press("j");
		await press("k");
		expect(cursor()).toEqual(["t12"]);
		await press("Enter");
		expect(reading()).toBe("t12");
		expect(el("board-main").dataset.view).toBe("reader");
		await press("Escape");
		expect(el("board-main").dataset.view).toBe("index");
		expect(cursor()).toEqual(["t12"]);
		expect(doc.activeElement).toBe(row("t12"));
	});

	it("steps the channel with [ and ]", async () => {
		await shown();
		await press("]");
		expect([channel()?.includes("#e7"), rowIds()]).toEqual([true, ["t7"]]);
		await press("]");
		expect(rowIds()).toEqual(["t12"]);
		await press("[");
		await press("[");
		expect(rowIds()).toEqual(["t7", "t12", "t45"]);
	});

	it("opens the next new thread with n, leaves the chosen channel for it, and says when none is left", async () => {
		const pane = await shown();
		board.post("t45", LEAD, "E45-REPLY: understood");
		await poll(pane);
		await press("]");
		await press("n");
		expect(reading()).toBe("t45");
		expect(channel()).toContain("all");
		await press("n");
		expect(el("message").textContent).toContain("no more new");
	});

	it("folds a long post to its first 6 and last 4 lines, and unfolds it with e", async () => {
		board.post("t7", ORCH, Array.from({ length: 20 }, (_, at) => `line-${at + 1};`).join("\n"));
		await shown({ thread: "t7" });
		const long = () => posts()[2] as FakeElement;
		const has = () => [6, 7, 16, 17].map((n) => long().textContent.includes(`line-${n};`));
		expect(has()).toEqual([true, false, false, true]);
		expect(long().querySelector(".fold")).not.toBeNull();
		await press("e");
		expect(has()).toEqual([true, true, true, true]);
		await press("e");
		expect(has()).toEqual([true, false, false, true]);
	});

	it("takes no key from a text field, with a modifier, or while the tab is hidden", async () => {
		await shown();
		await press("j", { target: Object.assign(doc.createElement("textarea"), {}) });
		await press("j", { target: doc.createElement("input") });
		await press("j", { ctrlKey: true });
		await press("j", { metaKey: true });
		expect(cursor()).toEqual(["t7"]);
		el("board-view").hidden = true;
		await press("j");
		expect(cursor()).toEqual(["t7"]);
	});
});

describe("the new marks", () => {
	it("marks nothing on the first visit", async () => {
		await shown();
		expect(["t7", "t12", "t45"].map(mark)).toEqual(["", "", ""]);
		expect(el("tab-new").textContent).toBe("");
		expect(JSON.parse(stored.get(SEEN) ?? "null")).toEqual({ t7: 2, t12: 1, t45: 1 });
	});

	it("marks a new reply +k and a new thread N, and counts them on the tab also while the tab is hidden", async () => {
		const pane = await shown();
		el("board-view").hidden = true;
		board.post("t12", ORCH, "E12-REPLY: keep 3");
		board.thread("t99", "e7", ORCH, "E7-NOTICE: hello");
		await poll(pane);
		expect([mark("t12"), mark("t99"), mark("t7")]).toEqual(["+1", "N", ""]);
		expect(row("t12").dataset.unread).toBe("true");
		expect(el("tab-new").textContent).toBe("+2");
	});

	it("keeps a mark over a reload, and clears it on read", async () => {
		await shown();
		board.post("t12", ORCH, "E12-REPLY: keep 3");
		newDocument();
		await shown();
		expect(mark("t12")).toBe("+1");
		row("t12").click();
		await flush();
		expect(mark("t12")).toBe("");
		expect(el("tab-new").textContent).toBe("");
		newDocument();
		await shown();
		expect(mark("t12")).toBe("");
	});

	it("treats a corrupt store as a first visit", async () => {
		stored.set(SEEN, "{not json");
		await shown();
		expect(["t7", "t12", "t45"].map(mark)).toEqual(["", "", ""]);
	});
});

describe("a poll", () => {
	it("leaves the DOM alone when nothing changed", async () => {
		const pane = await shown({ thread: "t7" });
		const before = [...rows(), ...posts(), ...channels()];
		await poll(pane);
		const after = [...rows(), ...posts(), ...channels()];
		expect(after).toHaveLength(before.length);
		after.forEach((node, at) => expect(node).toBe(before[at]));
	});

	it("appends the new posts of the open thread without redrawing the old ones, and marks them read", async () => {
		const pane = await shown({ thread: "t7" });
		const first = posts()[0];
		board.post("t7", LEAD, "E7-STATUS: slice 2 runs");
		await poll(pane);
		expect(posts()).toHaveLength(3);
		expect(posts()[0]).toBe(first);
		expect(mark("t7")).toBe("");
		expect(cursor()).toEqual(["t7"]);
	});

	it("keeps the old data when a read fails", async () => {
		const pane = await shown({ thread: "t7" });
		failing = true;
		await poll(pane);
		expect(rowIds()).toEqual(["t7", "t12", "t45"]);
		expect(posts()).toHaveLength(2);
	});

	it("says that the board did not load when the first read fails, and draws it on the next poll", async () => {
		failing = true;
		const pane = await shown();
		expect(el("thread-list").textContent).toContain("did not load");
		failing = false;
		await poll(pane);
		expect(rowIds()).toEqual(["t7", "t12", "t45"]);
	});
});
