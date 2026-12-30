import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FakeDocument, type FakeElement } from "../../test_support/fake_page_document.ts";

// openrig-borrowings slice 22: the card of an ended team lead reads "Process ended", names the lead, and offers Answer and Dismiss.

const NOW = 1_765_700_000_000;
const LEAD = { id: "team-lead-7", task: "Fix the reader queue", status: "needs you", lastActivity: NOW, openItems: 1 };
const ITEM = { kind: "process-exit", childId: LEAD.id, level: "N1", verdict: "ASK", actionHash: "exit-1", readingHash: "", text: "The process of team-lead-7 ended.", reason: "Its work is not done.", number: 4, time: NOW };

let doc: FakeDocument;
const holder = globalThis as { document?: unknown };

beforeEach(() => {
	doc = new FakeDocument(["digest-title", "last-visit", "summary-span", "summary-text", "items"]);
	holder.document = doc;
});

afterEach(() => {
	delete holder.document;
});

describe("the card of a process exit item", () => {
	it("reads Process ended with the number and the team lead, and not Question, and offers Answer and Dismiss only", async () => {
		const { mountDigestPane } = (await import("./digest_pane.js")) as { mountDigestPane(deps: object): { render(view: object): void } };
		mountDigestPane({ post: async () => true, press: async () => "denied", canSend: () => true, onSent: async () => {} }).render({ lead: LEAD, items: [ITEM], visitedAt: null, openedAt: NOW });
		const card = (doc.getElementById("items") as FakeElement).querySelector(".item")!;
		const kind = card.querySelector(".kind")!.textContent;
		expect(kind).toContain("Process ended");
		expect(kind).toContain("#4");
		expect(kind).toContain("team-lead-7");
		expect(kind).not.toContain("Question");
		expect(card.querySelectorAll("button")).toHaveLength(2);
		expect(card.querySelector('button[data-press="dismiss"]')).not.toBeNull();
	});
});
