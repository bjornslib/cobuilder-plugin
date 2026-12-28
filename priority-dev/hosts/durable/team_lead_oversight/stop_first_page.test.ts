import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FakeDocument } from "../test_support/fake_page_document.ts";
import type { ReadState } from "../test_support/stop_first_scene.ts";

const NOW = 1_765_700_000_000;
const LEAD = { id: "team-lead-7", task: "Fix the reader queue", status: "working", lastActivity: NOW, openItems: 0, lastStopAt: NOW };
const CAUSE = "priority read exited with 1: cannot read the session file";

type DigestPane = { render(view: { lead: typeof LEAD & { reading: ReadState }; items: []; visitedAt: null; openedAt: number }): void };
type MountDigestPane = (deps: { post(body: object): Promise<boolean>; press(): Promise<string>; canSend(): boolean; onSent(): Promise<void> }) => DigestPane;

const holder = globalThis as { document?: unknown };
const page = readFileSync(new URL("../engineer_channels/web_page/index.html", import.meta.url), "utf8");
let doc: FakeDocument;

beforeEach(() => {
	doc = new FakeDocument([...page.matchAll(/ id="([^"]+)"/g)].map((found) => found[1] ?? ""));
	holder.document = doc;
});

afterEach(() => {
	delete holder.document;
});

describe("the digest pane of a team lead that stopped", () => {
	it("draws each change of the reading, and shows the cause of a reading that failed", async () => {
		const { mountDigestPane } = (await import("../engineer_channels/web_page/digest_pane.js")) as { mountDigestPane: MountDigestPane };
		const pane = mountDigestPane({ post: async () => true, press: async () => "sent", canSend: () => true, onSent: async () => {} });
		const shown = (reading: ReadState) => {
			pane.render({ lead: { ...LEAD, reading }, items: [], visitedAt: null, openedAt: NOW });
			return doc.body.textContent;
		};
		const reading = shown({ state: "reading" });
		const read = shown({ state: "read" });
		const notRead = shown({ state: "not read", cause: CAUSE });
		expect(notRead).toContain(CAUSE);
		expect(reading, "reading and read do not look the same").not.toBe(read);
		expect(shown({ state: "read" }), "the cause leaves with the state").not.toContain(CAUSE);
	});
});
