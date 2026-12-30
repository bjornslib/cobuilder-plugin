// openrig-borrowings slice 25: the own session of a team lead on the conversation tab.
//
// Contract of `conversation_pane.js`:
//   `#conv-source` holds two buttons, `data-source="own"` "Own session" and `data-source="orchestrator"` "Orchestrator entries", with `aria-pressed`.
//   It is hidden for the orchestrator conversation. A team lead conversation opens on its own session. `show` takes `{ conv, entry, src }`.
//   The own session is `GET /api/conversation/<id>?src=own&after=<n>`, which gives `{ entries, note?, error? }`. An entry links to
//   `#conv=<id>&src=own&entry=<n>`. The kinds of its filter are input, assistant, tool-call, and tool-result.
//   A `note` is the first line of `#conv-entries`. An `error` shows "The session file could not be read." and the cause. A load shows `.skeleton`.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FakeDocument, type FakeElement } from "../../test_support/fake_page_document.ts";
import { exportOf } from "../../test_support/host_modules.ts";

type Target = { conv?: string; entry?: number; src?: string };
type Pane = { show(target?: Target): Promise<void>; refresh(): Promise<void> };
type Mount = (deps: { load(path: string): Promise<unknown> }) => Pane;
type Entry = { n: number; kind: string; tool?: string; text: string; time: number };
type Own = { entries: Entry[]; note?: string; error?: string };

const ORCHESTRATOR = "1";
const LEAD = "team-lead-7";
const OTHER = "team-lead-8";
const LIST = [
	{ id: ORCHESTRATOR, kind: "orchestrator", title: "Orchestrator", entries: 1 },
	{ id: LEAD, kind: "team-lead", title: "Fix the reader", entries: 1 },
	{ id: OTHER, kind: "team-lead", title: "Fix the writer", entries: 1 },
];
const entry = (n: number, kind: string, text: string, tool?: string): Entry => ({ n, kind, text, time: 1_765_700_000_000 + n, ...(tool === undefined ? {} : { tool }) });
const OWN = () => [entry(1, "input", "Fix the reader"), entry(2, "assistant", "Running."), entry(3, "tool-call", '{"command":"npm test"}', "bash"), entry(4, "tool-result", "ok [secret:API_KEY]", "bash")];
const SCRIPT = '<script>alert(1)</script><img src=x onerror="alert(2)">';

let doc: FakeDocument;
let paths: string[];
let own: Record<string, Own>;
/** A load of the own session of a lead with a gate here waits for it. */
let gates: Record<string, Promise<void>>;
const holder = globalThis as { document?: unknown };

beforeEach(() => {
	doc = new FakeDocument(["conv-view", "conv-list", "conv-source", "conv-kinds", "conv-entries", "conv-check"]);
	holder.document = doc;
	paths = [];
	gates = {};
	own = { [LEAD]: { entries: OWN() }, [OTHER]: { entries: [entry(1, "input", "goal of the other lead")] } };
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
	if (url.searchParams.get("src") !== "own") return { entries: [entry(1, "report", `thread of ${id}`)].filter((found) => found.n > after) };
	const body = structuredClone(own[id] ?? { entries: [] });
	await gates[id];
	return { ...body, entries: body.entries.filter((found) => found.n > after) };
}

async function flush(): Promise<void> {
	for (let turn = 0; turn < 10; turn++) await Promise.resolve();
	const { promise, resolve } = Promise.withResolvers<void>();
	setImmediate(resolve);
	await promise;
}

async function shown(target: Target = { conv: LEAD }) {
	const mount = await exportOf<Mount>("../engineer_channels/web_page/conversation_pane.js", "mountConversationPane");
	const pane = mount({ load });
	void pane.show(target);
	await flush();
	return pane;
}

const el = (id: string) => doc.getElementById(id) as FakeElement;
const box = () => el("conv-entries");
const rows = () => box().querySelectorAll("[data-entry]");
const conv = (id: string) => el("conv-list").querySelector(`[data-conv="${id}"]`) as FakeElement;
function source(name: "own" | "orchestrator"): FakeElement {
	const found = el("conv-source").querySelector(`button[data-source="${name}"]`);
	expect(found, `the source button ${name}`).not.toBeNull();
	return found as FakeElement;
}
const kindButtons = () => el("conv-kinds").querySelectorAll("button").filter((button) => !button.hidden).map((button) => button.dataset.kind);
const asked = () => paths.map((path) => new URL(path, "http://page")).filter((url) => url.pathname !== "/api/conversations").at(-1) as URL;

describe("the source switch", () => {
	it("shows the own session of a lead first", async () => {
		await shown();
		expect([source("own").textContent, source("orchestrator").textContent]).toEqual(["Own session", "Orchestrator entries"]);
		expect([source("own").getAttribute("aria-pressed"), source("orchestrator").getAttribute("aria-pressed")]).toEqual(["true", "false"]);
		expect(el("conv-source").hidden).toBe(false);
		expect(asked().searchParams.get("src")).toBe("own");
		expect(rows().map((row) => [row.dataset.entry, row.dataset.kind])).toEqual([["1", "input"], ["2", "assistant"], ["3", "tool-call"], ["4", "tool-result"]]);
		rows().forEach((row, at) => expect(row.textContent).toContain(OWN()[at]!.text));
		expect(rows()[2]!.textContent).toContain("bash");
		expect(rows()[1]!.querySelector("a")?.getAttribute("href")).toBe(`#conv=${LEAD}&src=own&entry=2`);
	});

	it("changes to the orchestrator entries and back", async () => {
		await shown();
		source("orchestrator").click();
		await flush();
		expect(asked().searchParams.get("src")).toBeNull();
		expect(rows().map((row) => row.textContent.includes("thread of"))).toEqual([true]);
		expect(rows()[0]!.querySelector("a")?.getAttribute("href")).toBe(`#conv=${LEAD}&entry=1`);
		expect(source("orchestrator").getAttribute("aria-pressed")).toBe("true");
		expect(kindButtons()).toContain("report");
		source("own").click();
		await flush();
		expect(rows()).toHaveLength(4);
		expect(kindButtons()).not.toContain("report");
	});

	it("is not there for the orchestrator", async () => {
		await shown({ conv: ORCHESTRATOR });
		expect(el("conv-source").hidden).toBe(true);
		expect(asked().searchParams.get("src")).toBeNull();
		conv(LEAD).click();
		await flush();
		expect(el("conv-source").hidden).toBe(false);
		expect(asked().searchParams.get("src")).toBe("own");
	});

	it("filters the own entries by kind, and the filter returns to all with another source", async () => {
		await shown();
		expect(kindButtons()).toEqual(["all", "input", "assistant", "tool-call", "tool-result"]);
		el("conv-kinds").querySelector('button[data-kind="tool-call"]')?.click();
		expect(rows().filter((row) => !row.hidden).map((row) => row.dataset.entry)).toEqual(["3"]);
		source("orchestrator").click();
		await flush();
		source("own").click();
		await flush();
		expect(rows().filter((row) => !row.hidden)).toHaveLength(4);
	});

	it("marks the entry of a link", async () => {
		await shown({ conv: LEAD, entry: 3, src: "own" });
		expect(rows().filter((row) => row.getAttribute("aria-current") === "true").map((row) => row.dataset.entry)).toEqual(["3"]);
	});
});

describe("the states of the own session", () => {
	it("shows skeleton lines while it loads", async () => {
		const gate = Promise.withResolvers<void>();
		gates[LEAD] = gate.promise;
		await shown();
		expect(box().querySelector(".skeleton")).not.toBeNull();
		gate.resolve();
		await flush();
		expect(box().querySelector(".skeleton")).toBeNull();
		expect(rows()).toHaveLength(4);
	});

	it("shows the cause of an unreadable file, not an empty list, and keeps the orchestrator entries", async () => {
		own[LEAD] = { entries: [], error: "The safe read exited with 1: dd: failed to open" };
		await shown();
		expect(box().textContent).toContain("The session file could not be read.");
		expect(box().textContent).toContain("dd: failed to open");
		expect(box().textContent).not.toContain("No entries to show.");
		source("orchestrator").click();
		await flush();
		expect(rows()).toHaveLength(1);
		expect(box().textContent).not.toContain("could not be read");
	});

	it("says that there is no entry", async () => {
		own[LEAD] = { entries: [] };
		await shown();
		expect(box().textContent).toContain("No entries to show.");
		expect(box().textContent).not.toContain("could not be read");
	});

	it("shows the note of the host as its first line", async () => {
		own[LEAD] = { entries: OWN(), note: "Only the newest 500 entries show." };
		await shown();
		expect(box().children[0]!.textContent).toBe("Only the newest 500 entries show.");
		expect(rows()).toHaveLength(4);
	});

	it("shows markup of a session, of a cause, and of a note as text only", async () => {
		own[LEAD] = { entries: [entry(1, "tool-result", SCRIPT, SCRIPT)], note: `note ${SCRIPT}` };
		own[OTHER] = { entries: [], error: `cause ${SCRIPT}` };
		await shown();
		const noElement = () => {
			for (const tag of ["script", "img"]) expect(box().querySelector(tag), tag).toBeNull();
		};
		expect(rows()[0]!.textContent).toContain(SCRIPT);
		expect(box().textContent).toContain(`note ${SCRIPT}`);
		noElement();
		conv(OTHER).click();
		await flush();
		expect(box().textContent).toContain(`cause ${SCRIPT}`);
		noElement();
	});
});

describe("a refresh of the own session", () => {
	it("adds a new entry once", async () => {
		const pane = await shown();
		own[LEAD]!.entries.push(entry(5, "assistant", "Fixed."));
		for (let poll = 0; poll < 2; poll++) {
			await pane.refresh();
			await flush();
		}
		expect(rows().map((row) => row.dataset.entry)).toEqual(["1", "2", "3", "4", "5"]);
		expect(asked().searchParams.get("src")).toBe("own");
	});

	it("shows a rewritten session, with no old entry", async () => {
		const pane = await shown();
		own[LEAD] = { entries: [entry(1, "input", "a new session")] };
		await pane.refresh();
		await flush();
		expect(rows().map((row) => row.dataset.entry)).toEqual(["1"]);
		expect(rows()[0]!.textContent).toContain("a new session");
	});

	it("shows the cause when the file is not readable any more", async () => {
		const pane = await shown();
		own[LEAD] = { entries: [], error: "The safe read exited with 1: link" };
		await pane.refresh();
		await flush();
		expect(box().textContent).toContain("The session file could not be read.");
		expect(rows()).toHaveLength(0);
	});
});

describe("a late answer", () => {
	it.each(["another lead", "the orchestrator entries"])("does not show after the person chose %s", async (choice) => {
		const gate = Promise.withResolvers<void>();
		gates[LEAD] = gate.promise;
		await shown();
		if (choice === "another lead") conv(OTHER).click();
		else source("orchestrator").click();
		await flush();
		gate.resolve();
		await flush();
		expect(box().textContent).toContain(choice === "another lead" ? "goal of the other lead" : `thread of ${LEAD}`);
		expect(box().textContent).not.toContain("Running.");
	});
});
