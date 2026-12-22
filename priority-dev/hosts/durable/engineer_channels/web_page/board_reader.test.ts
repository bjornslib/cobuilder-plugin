import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Board, boardScene, LEAD, ORCH } from "../../test_support/board_page_scene.ts";
import { FakeDocument, type FakeElement } from "../../test_support/fake_page_document.ts";
import { exportOf } from "../../test_support/host_modules.ts";

// Slice 23, the reader of `board_pane.js`: the subject line of the open thread, and a thread whose posts do not load.

type Pane = { show(target?: { thread?: string }): Promise<void>; refresh(): Promise<void> };
type Mount = (deps: { load(path: string): Promise<unknown> }) => Pane;

const IDS = ["board-view", "channel-list", "board-main", "board-index", "index-title", "index-note", "thread-list", "board-reader", "back", "subject", "posts", "message", "tab-new"];
const SEEN = "priority.board.seen";
const holder = globalThis as Record<string, unknown>;

let doc: FakeDocument;
let board: Board;
let stored: Map<string, string>;
let threadFails: boolean;

function stub(name: string, value: unknown): void {
	Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

beforeEach(() => {
	stored = new Map();
	stub("localStorage", { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value), removeItem: (key: string) => void stored.delete(key) });
	stub("history", { replaceState() {} });
	doc = new FakeDocument(IDS);
	stub("document", doc);
	threadFails = false;
	board = boardScene();
	board.thread("t7", "e7", LEAD, "E7-BLOCKER: the fixture is missing");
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

async function shown(target?: { thread?: string }): Promise<Pane> {
	const mount = await exportOf<Mount>("../engineer_channels/web_page/board_pane.js", "mountBoardPane");
	const pane = mount({ load: async (path) => (threadFails && path.startsWith("/api/board/thread/") ? null : board.get(path)) });
	await pane.show(target);
	await flush();
	return pane;
}

const el = (id: string) => doc.getElementById(id) as FakeElement;
const row = () => el("thread-list").querySelector('[data-id="t7"]') as FakeElement;

describe("the subject of the open thread", () => {
	it('counts one post as "1 post"', async () => {
		await shown({ thread: "t7" });
		expect(el("subject").textContent).toMatch(/\b1 post\b/);
	});

	it("names a new replier after the poll that adds their post", async () => {
		const pane = await shown({ thread: "t7" });
		expect(el("subject").textContent).not.toContain(ORCH.name);
		board.post("t7", ORCH, "E7-REPLY: the file is restored");
		await pane.refresh();
		await flush();
		expect(el("subject").textContent).toContain(ORCH.name);
		expect(el("subject").textContent).toContain("2 posts");
	});
});

describe("a thread whose posts do not load", () => {
	it("is not marked read", async () => {
		const pane = await shown();
		board.post("t7", ORCH, "E7-REPLY: the file is restored");
		await pane.refresh();
		await flush();
		threadFails = true;
		row().click();
		await flush();
		expect(row().querySelector(".mark")?.textContent).toBe("+1");
		expect(JSON.parse(stored.get(SEEN) ?? "null")).toEqual({ t7: 1 });
	});
});
