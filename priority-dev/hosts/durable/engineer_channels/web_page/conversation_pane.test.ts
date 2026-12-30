import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ENTRY_KINDS, type ConversationEntry, type ConversationSummary } from "../../test_support/conversation_view_scene.ts";
import { FakeDocument, type FakeElement } from "../../test_support/fake_page_document.ts";
import { exportOf } from "../../test_support/host_modules.ts";

// Slice 25, the conversation tab of the web page. The pane mounts on a fake document that holds the four elements of the tab. The contract of
// `conversation_pane.js`:
//   mountConversationPane({ load })   `load(path)` resolves the parsed JSON of a GET on the host, or null when it failed.
//   pane.show(target?)                opens the tab: shows `#conv-view`, loads `/api/conversations`, and draws one element with `data-conv=<id>` for each conversation
//                                     in `#conv-list` (a button; its click chooses the conversation). It chooses `target.conv`, or the first conversation with no
//                                     target, loads `/api/conversation/<id>?after=0`, and draws one element with `data-entry=<n>` and `data-kind=<kind>` for each entry in
//                                     `#conv-entries`, in order: its `text`, its `tool` when it has one, and a link `<a href="#conv=<id>&entry=<n>">`.
//                                     The chosen conversation and the entry of `target.entry` carry `aria-current="true"`.
//   pane.refresh()                    loads `/api/conversation/<id>?after=<last n>` for the chosen conversation, and adds the new entries.
//   `#conv-kinds` holds one button for each kind with `data-kind=<kind>`, and one with `data-kind="all"`. A click on a kind shows only the entries of that kind
//   (`aria-pressed="true"` on the button; the other entries have `hidden` or are not drawn), and a click on "all" shows every entry again.
// The fake document has no event bubbling, so each button holds its own click listener. Text goes in as text.

type Target = { conv?: string; entry?: number };
type Pane = { show(target?: Target): Promise<void>; refresh(): Promise<void> };
type Mount = (deps: { load(path: string): Promise<unknown>; checkOf?: ((id: string) => unknown) | undefined }) => Pane;

const ORCHESTRATOR = "1";
const LEAD = "team-lead-7";
const LIST: ConversationSummary[] = [
	{ id: ORCHESTRATOR, kind: "orchestrator", title: "Orchestrator", entries: 5 },
	{ id: LEAD, kind: "team-lead", title: "Fix the reader queue", entries: 2 },
];
const entry = (n: number, kind: string, text: string, extra: Partial<ConversationEntry> = {}): ConversationEntry => ({ n, kind, text, time: 1_765_700_000_000 + n, ...extra });
const ORCHESTRATOR_ENTRIES = [
	entry(1, "input", "<team-lead-data childId=\"team-lead-7\">", { role: "user" }),
	entry(2, "tool-call", '{"childId":"team-lead-7","text":"Run the tests again. Also run the linter."}', { role: "assistant", tool: "steer_team_lead" }),
	entry(3, "gate", "ASK no-match"),
	entry(4, "attention", "Run the tests again. Also run the linter."),
	entry(5, "tool-result", "Steer outcome: blocked.", { role: "toolResult", tool: "steer_team_lead" }),
];
const LEAD_ENTRIES = [entry(1, "gate", "ASK no-match"), entry(2, "attention", "Run the tests again. Also run the linter.")];

const ids = ["conv-view", "conv-list", "conv-source", "conv-kinds", "conv-entries", "conv-check"];
let doc: FakeDocument;
let paths: string[];
let data: Record<string, ConversationEntry[]>;
const holder = globalThis as { document?: unknown };

beforeEach(() => {
	doc = new FakeDocument(ids);
	(doc.getElementById("conv-view") as FakeElement).hidden = true;
	holder.document = doc;
	paths = [];
	data = { [ORCHESTRATOR]: [...ORCHESTRATOR_ENTRIES], [LEAD]: [...LEAD_ENTRIES] };
});

afterEach(() => {
	delete holder.document;
});

async function load(path: string): Promise<unknown> {
	paths.push(path);
	const url = new URL(path, "http://page");
	if (url.pathname === "/api/conversations") return LIST;
	const id = decodeURIComponent(url.pathname.replace("/api/conversation/", ""));
	const after = Number(url.searchParams.get("after") ?? 0);
	return { entries: (data[id] ?? []).filter((found) => found.n > after) };
}

/** Let the loads settle and the pane draw. */
async function flush(): Promise<void> {
	for (let turn = 0; turn < 10; turn++) await Promise.resolve();
	const { promise, resolve } = Promise.withResolvers<void>();
	setImmediate(resolve);
	await promise;
}

async function shown(target?: Target, checkOf?: (id: string) => unknown) {
	const mount = await exportOf<Mount>("../engineer_channels/web_page/conversation_pane.js", "mountConversationPane");
	const pane = mount({ load, checkOf });
	await pane.show(target);
	await flush();
	return pane;
}

const el = (id: string) => doc.getElementById(id) as FakeElement;
const rows = () => el("conv-list").querySelectorAll("[data-conv]");
const entryRows = () => el("conv-entries").querySelectorAll("[data-entry]");
const visible = () => entryRows().filter((row) => !row.hidden);
const kindButton = (kind: string) => el("conv-kinds").querySelector(`button[data-kind="${kind}"]`);
const current = (nodes: FakeElement[]) => nodes.filter((node) => node.getAttribute("aria-current") === "true");

describe("opening the tab", () => {
	it("shows the tab and lists each conversation of the host with its title", async () => {
		await shown();
		expect(el("conv-view").hidden).toBe(false);
		expect(paths[0]).toBe("/api/conversations");
		expect(rows().map((row) => row.dataset.conv)).toEqual([ORCHESTRATOR, LEAD]);
		expect(rows()[1]?.textContent).toContain("Fix the reader queue");
	});

	it("chooses the first conversation, and shows its entries in order with their kinds and texts", async () => {
		await shown();
		expect(current(rows()).map((row) => row.dataset.conv)).toEqual([ORCHESTRATOR]);
		expect(paths.some((path) => new URL(path, "http://page").pathname === `/api/conversation/${ORCHESTRATOR}`)).toBe(true);
		expect(entryRows().map((row) => row.dataset.entry)).toEqual(["1", "2", "3", "4", "5"]);
		expect(entryRows().map((row) => row.dataset.kind)).toEqual(ORCHESTRATOR_ENTRIES.map((found) => found.kind));
		entryRows().forEach((row, at) => expect(row.textContent, `entry ${at + 1}`).toContain((ORCHESTRATOR_ENTRIES[at] as ConversationEntry).text));
	});

	it("shows the tool of a tool call and of a tool result", async () => {
		await shown();
		for (const row of entryRows().filter((found) => found.dataset.kind === "tool-call" || found.dataset.kind === "tool-result")) expect(row.textContent).toContain("steer_team_lead");
	});
});

// Openrig slice 27: the conversation of a job with a check shows its state above the entries.
describe("the check line of a team lead conversation", () => {
	const checkText = () => (doc.getElementById("conv-check") as FakeElement).textContent;

	it("follows the state of the chosen job, and is absent for the orchestrator", async () => {
		let state = "running";
		const pane = await shown({ conv: LEAD }, (id) => (id === LEAD ? { state, changed: [] } : undefined));
		expect(checkText()).toBe("Check: running");

		state = "met";
		await pane.refresh();
		await flush();
		expect(checkText()).toBe("Check: met");

		await pane.show({ conv: ORCHESTRATOR });
		await flush();
		expect(checkText()).toBe("");
	});
});

describe("choosing a conversation", () => {
	it("loads and shows the entries of the conversation that a click chooses, and no other", async () => {
		await shown();
		rows()[1]?.click();
		await flush();
		// Openrig slice 25: a lead conversation opens on its own session, so its thread and records are behind "Orchestrator entries".
		el("conv-source").querySelector('button[data-source="orchestrator"]')?.click();
		await flush();
		expect(paths.some((path) => new URL(path, "http://page").pathname === `/api/conversation/${LEAD}`)).toBe(true);
		expect(entryRows().map((row) => row.dataset.entry)).toEqual(["1", "2"]);
		expect(entryRows().map((row) => row.dataset.kind)).toEqual(["gate", "attention"]);
		expect(current(rows()).map((row) => row.dataset.conv)).toEqual([LEAD]);
	});
});

describe("the filter by kind", () => {
	it("holds one button for each kind, and one for all", async () => {
		await shown();
		for (const kind of [...ENTRY_KINDS, "all"]) expect(kindButton(kind), `the button of ${kind}`).not.toBeNull();
	});

	it("shows only the entries of the kind that a click names, and every entry again after all", async () => {
		await shown();
		kindButton("tool-call")?.click();
		await flush();
		expect(visible().map((row) => row.dataset.kind)).toEqual(["tool-call"]);
		expect(kindButton("tool-call")?.getAttribute("aria-pressed")).toBe("true");
		kindButton("gate")?.click();
		await flush();
		expect(visible().map((row) => row.dataset.entry)).toEqual(["3"]);
		kindButton("all")?.click();
		await flush();
		expect(visible().map((row) => row.dataset.entry)).toEqual(["1", "2", "3", "4", "5"]);
	});
});

describe("the link of an entry", () => {
	it("is #conv=<id>&entry=<n> on every entry", async () => {
		await shown();
		expect(entryRows().length).toBe(5);
		for (const row of entryRows()) expect(row.querySelector("a")?.getAttribute("href")).toBe(`#conv=${ORCHESTRATOR}&entry=${row.dataset.entry}`);
		rows()[1]?.click();
		await flush();
		el("conv-source").querySelector('button[data-source="orchestrator"]')?.click();
		await flush();
		expect(entryRows().length).toBe(2);
		for (const row of entryRows()) expect(row.querySelector("a")?.getAttribute("href")).toBe(`#conv=${LEAD}&entry=${row.dataset.entry}`);
	});
});

describe("opening an entry", () => {
	it("chooses the conversation of the link and marks its entry, and no other entry", async () => {
		await shown({ conv: LEAD, entry: 2 });
		expect(current(rows()).map((row) => row.dataset.conv)).toEqual([LEAD]);
		expect(current(entryRows()).map((row) => row.dataset.entry)).toEqual(["2"]);
	});

	it("marks the entry of the first conversation when the link names it", async () => {
		await shown({ conv: ORCHESTRATOR, entry: 4 });
		expect(current(entryRows()).map((row) => row.dataset.entry)).toEqual(["4"]);
	});
});

describe("a refresh", () => {
	it("asks only for the entries after the last one that it shows, and adds them once", async () => {
		const pane = await shown();
		data[ORCHESTRATOR]?.push(entry(6, "assistant", "Tool result: Steer outcome: blocked.", { role: "assistant" }));
		await pane.refresh();
		await flush();
		const asked = paths.filter((path) => new URL(path, "http://page").pathname === `/api/conversation/${ORCHESTRATOR}`).at(-1) as string;
		expect(new URL(asked, "http://page").searchParams.get("after")).toBe("5");
		expect(entryRows().map((row) => row.dataset.entry)).toEqual(["1", "2", "3", "4", "5", "6"]);
		await pane.refresh();
		await flush();
		expect(entryRows()).toHaveLength(6);
	});
});
