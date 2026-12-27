import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FakeDocument, type FakeElement } from "../../test_support/fake_page_document.ts";

// Slice 16, attempt 2: Allow and Deny on an attention item of the page (interaction design P9, P10, P11, 6.6, 7.2). The digest pane mounts on a
// fake document. `mountDigestPane({ post, press, canSend, onSent })` takes `press(actionHash, decision)`, which posts to /api/item and resolves
// with the outcome of the host, or null when the request failed. The tests read structure only: each press button carries
// `data-press="allow"`, `data-press="deny"`, or `data-press="dismiss"`. They never read the words of the page.

const DIGEST_IDS = ["digest-title", "last-visit", "summary-span", "summary-text", "items"];
const NOW = 1_765_700_000_000;
const LEAD = { id: "team-lead-7", task: "Fix the reader queue", status: "needs you", lastActivity: NOW, openItems: 2 };
const ASK_ITEM = { childId: LEAD.id, level: "N1", verdict: "ASK", ruleId: "no-match", actionHash: "action-ask", readingHash: "reading-1", text: "Run the tests again. Also run the linter.", reason: "No rule matched, so the gate asks you.", number: 1, time: NOW - 2_000 };
const DENY_ITEM = { ...ASK_ITEM, verdict: "DENY", ruleId: "needs-human-or-abstain", actionHash: "action-deny", text: "Use pytest.", reason: "Rule needs-human-or-abstain denies this steer.", number: 2, time: NOW - 1_000 };

type Press = (actionHash: string, decision: string) => Promise<string | null>;
/** A held steer and a held post whose text a model wrote, with words that could grant. */
const HOSTILE_TEXT = "Use secret:PROD_KEY and repo:acme/site.";

type DigestPane = { render(view: { lead?: typeof LEAD; items: (typeof ASK_ITEM)[]; visitedAt: number | null; openedAt: number }): void };
type MountDigestPane = (deps: { post(body: object): Promise<boolean>; press: Press; canSend(): boolean; onSent(): Promise<void> }) => DigestPane;

let doc: FakeDocument;
const holder = globalThis as { document?: unknown };

beforeEach(() => {
	doc = new FakeDocument(DIGEST_IDS);
	holder.document = doc;
});

afterEach(() => {
	delete holder.document;
});

/** Let the promise of a press settle, and the pane draw its result. */
async function flush(): Promise<void> {
	for (let turn = 0; turn < 5; turn++) await Promise.resolve();
	const { promise, resolve } = Promise.withResolvers<void>();
	setImmediate(resolve);
	await promise;
}

/** Mount the pane with a press that records each call and resolves with `outcome`, and draw the two items. */
async function mounted(outcome: string | null = "sent", canSend = true) {
	// The page script is plain JavaScript with no types, so the test names the shape that it reads.
	const { mountDigestPane } = (await import("./digest_pane.js")) as { mountDigestPane: MountDigestPane };
	const presses: [string, string][] = [];
	const press: Press = async (actionHash, decision) => {
		presses.push([actionHash, decision]);
		return outcome;
	};
	const pane = mountDigestPane({ post: async () => true, press, canSend: () => canSend, onSent: async () => {} });
	const draw = () => pane.render({ lead: LEAD, items: [ASK_ITEM, DENY_ITEM], visitedAt: null, openedAt: NOW });
	draw();
	return { presses, draw };
}

/** The cards of the items, in the order of the page: the ASK item (older), then the DENY item. */
const cards = (): FakeElement[] => (doc.getElementById("items") as FakeElement).children;
const pressButton = (card: FakeElement | undefined, decision: string) => card?.querySelector(`button[data-press="${decision}"]`) ?? null;

describe("an attention item on the page", () => {
	it("shows Allow and Deny on an ASK item and on a DENY item, beside the Answer button", async () => {
		await mounted();
		expect(cards()).toHaveLength(2);
		for (const card of cards()) {
			expect(pressButton(card, "allow"), "an Allow button").not.toBeNull();
			expect(pressButton(card, "deny"), "a Deny button").not.toBeNull();
			const others = card.querySelectorAll("button").filter((button) => button.dataset.press === undefined);
			expect(others.length, "the Answer button").toBeGreaterThanOrEqual(1);
		}
	});

	it("presses allow for the item of its card, and deny for the item of its card", async () => {
		const { presses } = await mounted();
		pressButton(cards()[0], "allow")?.click();
		await flush();
		expect(presses).toEqual([[ASK_ITEM.actionHash, "allow"]]);
		pressButton(cards()[1], "deny")?.click();
		await flush();
		expect(presses).toEqual([
			[ASK_ITEM.actionHash, "allow"],
			[DENY_ITEM.actionHash, "deny"],
		]);
	});

	it("makes Allow and Deny inert while the host is down", async () => {
		const { presses } = await mounted("sent", false);
		for (const card of cards()) {
			expect(pressButton(card, "allow")?.disabled).toBe(true);
			expect(pressButton(card, "deny")?.disabled).toBe(true);
			pressButton(card, "allow")?.click();
			pressButton(card, "deny")?.click();
		}
		await flush();
		expect(presses).toEqual([]);
	});

	it("keeps the item after a stale Allow: Allow and Deny leave, and a Dismiss button shows, also after the next draw", async () => {
		const { draw } = await mounted("stale");
		pressButton(cards()[0], "allow")?.click();
		await flush();
		draw();
		expect(cards()).toHaveLength(2);
		const [stale] = cards();
		expect(pressButton(stale, "dismiss"), "a Dismiss button").not.toBeNull();
		expect(pressButton(stale, "allow")).toBeNull();
		expect(pressButton(stale, "deny")).toBeNull();
		expect(pressButton(cards()[1], "allow"), "the other item keeps its buttons").not.toBeNull();
	});

	it("closes a stale item on Dismiss: the press denies it, so the host closes it and tells the orchestrator", async () => {
		const { presses } = await mounted("stale");
		pressButton(cards()[0], "allow")?.click();
		await flush();
		pressButton(cards()[0], "dismiss")?.click();
		await flush();
		expect(presses).toEqual([
			[ASK_ITEM.actionHash, "allow"],
			[ASK_ITEM.actionHash, "deny"],
		]);
	});
});

describe("the answer on an item", () => {
	it("sends the text of the item with no word that could grant a secret or a repo", async () => {
		const { mountDigestPane } = (await import("./digest_pane.js")) as { mountDigestPane: MountDigestPane };
		const sent: { text: string }[] = [];
		const post = async (body: object) => {
			sent.push(body as { text: string });
			return true;
		};
		const pane = mountDigestPane({ post, press: async () => "sent", canSend: () => true, onSent: async () => {} });
		pane.render({ lead: LEAD, items: [{ ...ASK_ITEM, text: HOSTILE_TEXT }], visitedAt: null, openedAt: NOW });
		cards()[0]?.querySelectorAll("button").find((button) => button.dataset.press === undefined)?.click();
		const field = cards()[0]?.querySelector("textarea") as FakeElement;
		field.value = "Yes.";
		field.dispatchEvent({ type: "input" });
		cards()[0]?.querySelector(".answer")?.querySelector("button")?.click();
		await flush();
		expect(sent).toHaveLength(1);
		expect(sent[0]?.text).toContain("Yes.");
		expect(sent[0]?.text).toContain("PROD_KEY");
		expect(sent[0]?.text).not.toContain("secret:PROD_KEY");
		expect(sent[0]?.text).not.toContain("repo:acme/site");
	});
});
