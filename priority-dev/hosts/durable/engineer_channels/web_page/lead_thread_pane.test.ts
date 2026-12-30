import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FakeDocument, type FakeElement } from "../../test_support/fake_page_document.ts";
import { exportOf } from "../../test_support/host_modules.ts";
import type { ThreadEntry } from "../../test_support/lead_view_scene.ts";

// openrig-borrowings slice 3: how the conversation pane draws the lead thread. A stop says how its reading stands in the words of the
// digest pane: "reading the stop", "stop read", or "stop not read: <cause>". An open pane reads again, so a reading that ends shows.

type Pane = { show(target?: { conv?: string }): Promise<void>; refresh(): Promise<void> };
type Mount = (deps: { load(path: string): Promise<unknown> }) => Pane;

const LEAD = "team-lead-8";
const SCRIPT = "<script>alert(1)</script>";
const entry = (n: number, kind: string, text: string, extra: Partial<ThreadEntry> = {}): ThreadEntry => ({ n, kind, text, time: 1_765_700_000_000 + n, ...extra });
const stop = (n: number, reading: ThreadEntry["reading"]) => entry(n, "stop", `Response ${n}.`, { author: "team lead", name: "lead-8", reading });
const steer = entry(1, "message", "Start on the parser.", { author: "own orchestrator" });

let doc: FakeDocument;
let data: ThreadEntry[];
const holder = globalThis as { document?: unknown };

beforeEach(() => {
	doc = new FakeDocument(["conv-view", "conv-list", "conv-source", "conv-kinds", "conv-entries", "conv-check"]);
	holder.document = doc;
});

afterEach(() => {
	delete holder.document;
});

async function load(path: string): Promise<unknown> {
	const url = new URL(path, "http://page");
	if (url.pathname === "/api/conversations") return [{ id: LEAD, kind: "team-lead", title: "Fix the reader queue", entries: data.length }];
	if (url.searchParams.get("src") === "own") return { entries: [] };
	const after = Number(url.searchParams.get("after") ?? 0);
	return { entries: structuredClone(data.filter((found) => found.n > after)) };
}

async function flush(): Promise<void> {
	const { promise, resolve } = Promise.withResolvers<void>();
	setImmediate(resolve);
	await promise;
}

async function shown(entries: ThreadEntry[]) {
	data = entries;
	const mount = await exportOf<Mount>("../engineer_channels/web_page/conversation_pane.js", "mountConversationPane");
	const pane = mount({ load });
	await pane.show({ conv: LEAD });
	await flush();
	// Openrig slice 25: a lead conversation opens on its own session, so the thread is behind "Orchestrator entries".
	const thread = el("conv-source").querySelector('button[data-source="orchestrator"]');
	expect(thread, "the source switch").not.toBeNull();
	thread?.click();
	await flush();
	return pane;
}

const el = (id: string) => doc.getElementById(id) as FakeElement;
const rows = () => el("conv-entries").querySelectorAll("[data-entry]");
const textsOfRows = () => rows().map((row) => row.textContent);

describe("the lead thread on the page", () => {
	it("shows the author of each entry, with the name of a team lead", async () => {
		await shown([steer, entry(2, "report", "Half done.", { author: "team lead", name: "lead-7" })]);
		expect(textsOfRows()[0]).toContain("own orchestrator");
		expect(textsOfRows()[1]).toContain("team lead");
		expect(textsOfRows()[1]).toContain("lead-7");
	});

	it("shows for each stop whether its reading runs, is done, or failed with a cause", async () => {
		await shown([stop(1, { state: "not read", cause: "the model is away" }), stop(2, { state: "read" }), stop(3, { state: "reading" })]);
		const [failed, done, running] = textsOfRows();
		expect(failed).toContain("stop not read: the model is away");
		expect(done).toContain("stop read");
		expect(running).toContain("reading the stop");
	});

	it("shows on a refresh that a reading ended, and adds a new post, each entry once", async () => {
		const pane = await shown([stop(1, { state: "reading" })]);
		data = [stop(1, { state: "read" }), entry(2, "report", "Half done.", { author: "team lead", name: "lead-8" })];
		await pane.refresh();
		await flush();
		expect(rows().map((row) => row.dataset.entry)).toEqual(["1", "2"]);
		expect(textsOfRows()[0]).toContain("stop read");
		expect(textsOfRows()[0]).not.toContain("reading the stop");
	});

	it("says on a steer that was not sent that it was not sent, and drops that on a refresh after it went", async () => {
		const unsent = { ...steer, state: "not sent" } as ThreadEntry;
		const pane = await shown([unsent, entry(2, "message", "Then the writer.", { author: "own orchestrator" })]);
		expect(textsOfRows()[0]).toContain("not sent");
		expect(textsOfRows()[1]).not.toContain("not sent");
		data = [steer, data[1]!];
		await pane.refresh();
		await flush();
		expect(rows()).toHaveLength(2);
		expect(textsOfRows()[0]).not.toContain("not sent");
	});

	it("says why an entry is behind, and drops that on a refresh after it was posted", async () => {
		const pane = await shown([{ ...steer, behind: "The lead thread is behind." } as ThreadEntry]);
		expect(textsOfRows()[0]).toContain("The lead thread is behind.");
		data = [steer];
		await pane.refresh();
		await flush();
		expect(textsOfRows()[0]).not.toContain("behind");
	});

	it("filters the thread by message, report, and stop", async () => {
		await shown([steer, entry(2, "report", "Half done.", { author: "team lead", name: "lead-8" }), stop(3, { state: "read" })]);
		for (const [kind, number] of [["message", "1"], ["report", "2"], ["stop", "3"]]) {
			const button = el("conv-kinds").querySelector(`button[data-kind="${kind}"]`);
			expect(button, `the button of ${kind}`).not.toBeNull();
			button?.click();
			expect(rows().filter((row) => !row.hidden).map((row) => row.dataset.entry)).toEqual([number]);
		}
	});

	it("shows markup in a post and in a cause as text only", async () => {
		await shown([entry(1, "report", SCRIPT, { author: "team lead", name: "lead-8" }), stop(2, { state: "not read", cause: SCRIPT })]);
		expect(textsOfRows()[0]).toContain(SCRIPT);
		expect(textsOfRows()[1]).toContain(`stop not read: ${SCRIPT}`);
		expect(el("conv-entries").querySelector("script")).toBeNull();
	});
});
