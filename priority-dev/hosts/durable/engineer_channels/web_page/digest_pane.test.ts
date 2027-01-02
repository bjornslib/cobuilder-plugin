import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FakeDocument, type FakeElement } from "../../test_support/fake_page_document.ts";

// Slice 16, attempt 2: Allow and Deny on an attention item of the page (interaction design P9, P10, P11, 6.6, 7.2). The digest pane mounts on a
// fake document. `mountDigestPane({ post, press, canSend, onSent })` takes `press(actionHash, decision)`, which posts to /api/item and resolves
// with the outcome of the host, or null when the request failed. The tests read structure only: each press button carries
// `data-press="allow"`, `data-press="deny"`, or `data-press="dismiss"`. They never read the words of the page.

const DIGEST_IDS = ["digest-title", "last-visit", "summary-span", "summary-text", "items"];
const NOW = 1_765_700_000_000;
const LEAD = { id: "team-lead-7", task: "Fix the reader queue", status: "stopped", lastActivity: NOW, openItems: 2 };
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
const cards = (): FakeElement[] => (doc.getElementById("items") as FakeElement).querySelectorAll(".item");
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

// Slice 7 of openrig-borrowings: the grant item (interaction design 6.1 and 7.1). It has no team lead. It shows the whole task as quoted data, each
// secret name with whether the engineer named it before, and the repo.

const GRANT_TASK = `Deploy it <img src=x onerror=alert(1)> with secret:DEPLOY_KEY in repo:example-owner/example-repo. ${"Check each step. ".repeat(60)}The end.`;
const GRANT_ITEM = {
	kind: "grant",
	level: "N2",
	verdict: "ASK",
	ruleId: "grant",
	actionHash: "action-grant",
	readingHash: "",
	text: GRANT_TASK,
	reason: "The studio had no room.",
	number: 15,
	time: NOW,
	grant: {
		task: GRANT_TASK,
		secrets: [
			{ name: "NPM_TOKEN", namedBefore: true },
			{ name: "DEPLOY_KEY", namedBefore: false },
		],
		repo: "example-owner/example-repo",
	},
};

describe("a grant item on the page", () => {
	async function grantCard(post: (body: object) => Promise<boolean> = async () => true) {
		const { mountDigestPane } = (await import("./digest_pane.js")) as { mountDigestPane: MountDigestPane };
		const presses: [string, string][] = [];
		const press: Press = async (actionHash, decision) => {
			presses.push([actionHash, decision]);
			return "sent";
		};
		const pane = mountDigestPane({ post, press, canSend: () => true, onSent: async () => {} });
		pane.render({ lead: LEAD, items: [GRANT_ITEM as unknown as typeof ASK_ITEM], visitedAt: null, openedAt: NOW });
		return { card: () => cards()[0] as FakeElement, presses };
	}

	it("shows its number, the whole task as quoted text, the repo, and the reason", async () => {
		const { card } = await grantCard();
		expect(card().querySelector(".data")?.textContent ?? "").toContain(GRANT_TASK);
		for (const part of ["Grant", "#15", "example-owner/example-repo", GRANT_ITEM.reason]) expect(card().textContent).toContain(part);
		const head = card().querySelector(".head")?.textContent ?? "";
		expect(head).not.toMatch(/steer|board/i);
		expect(card().textContent).not.toContain("The orchestrator wants to");
	});

	it("lists each secret name, and whether the engineer named it before", async () => {
		const { card } = await grantCard();
		const list = card().querySelector("ul.grant");
		expect(list?.getAttribute("aria-label")).toBe("Names that Allow gives");
		const row = (name: string) => list?.children.find((child) => child.textContent.includes(name))?.textContent ?? "";
		expect(row("NPM_TOKEN")).toContain("you named it before");
		expect(row("NPM_TOKEN")).not.toContain("you never named it");
		expect(row("DEPLOY_KEY")).toContain("you never named it");
		expect(row("DEPLOY_KEY")).not.toContain("you named it before");
	});

	it("presses allow and deny for its item", async () => {
		const { card, presses } = await grantCard();
		pressButton(card(), "allow")?.click();
		await flush();
		pressButton(card(), "deny")?.click();
		await flush();
		expect(presses).toEqual([
			[GRANT_ITEM.actionHash, "allow"],
			[GRANT_ITEM.actionHash, "deny"],
		]);
	});

	it("sends the answer with the item text made inert, and names no board post", async () => {
		const sent: { text: string }[] = [];
		const { card } = await grantCard(async (body) => {
			sent.push(body as { text: string });
			return true;
		});
		card().querySelectorAll("button").find((button) => button.dataset.press === undefined)?.click();
		const field = card().querySelector("textarea") as FakeElement;
		field.value = "Not yet.";
		field.dispatchEvent({ type: "input" });
		card().querySelector(".answer")?.querySelector("button")?.click();
		await flush();
		expect(sent).toHaveLength(1);
		for (const part of ["Not yet.", "#15", "DEPLOY_KEY", "example-owner/example-repo"]) expect(sent[0]?.text).toContain(part);
		expect(sent[0]?.text).not.toMatch(/(secret|repo):/);
		expect(sent[0]?.text).not.toMatch(/board post|the steer/i);
	});
});

// Slice 6 of ensemble-shapes: a cost-target attention item on the page.

const COST_TARGET_ITEM = {
	kind: "cost-target",
	level: "N1",
	verdict: "ASK",
	ruleId: "cost-target",
	actionHash: "action-cost-target",
	readingHash: "",
	text: "Goal reached its cost target.",
	reason: "Spend reached the budget or used an unpriced model. Raise the target or stop the goal.",
	number: 20,
	time: NOW,
};

describe("a cost-target item on the page", () => {
	async function costTargetCard() {
		const { mountDigestPane } = (await import("./digest_pane.js")) as { mountDigestPane: MountDigestPane };
		const presses: { actionHash: string; decision: string; usd?: number | null }[] = [];
		const press = async (actionHash: string, decision: string, _onReason?: (why: string) => void, usd?: number | null) => {
			presses.push({ actionHash, decision, ...(usd === undefined ? {} : { usd }) });
			return decision === "stop" ? "stopped" : "raised";
		};
		const pane = mountDigestPane({
			post: async () => true,
			press: press as Press,
			canSend: () => true,
			onSent: async () => {},
		});
		pane.render({ lead: LEAD, items: [COST_TARGET_ITEM as unknown as typeof ASK_ITEM], visitedAt: null, openedAt: NOW });
		return { card: () => cards()[0] as FakeElement, presses };
	}

	it("renders stopped at cost target (not steer gate) and shows Raise with USD input and Stop instead of Allow/Deny", async () => {
		const { card } = await costTargetCard();
		const kindText = card().querySelector(".kind")?.textContent ?? "";
		expect(kindText.toLowerCase()).toContain("stopped at cost target");
		expect(card().textContent.toLowerCase()).not.toContain("steer gate");

		expect(pressButton(card(), "allow")).toBeNull();
		expect(pressButton(card(), "deny")).toBeNull();
		const buttons = card().querySelectorAll("button");
		expect(buttons.some((b) => b.textContent.trim().toLowerCase() === "allow")).toBe(false);
		expect(buttons.some((b) => b.textContent.trim().toLowerCase() === "deny")).toBe(false);

		const raiseBtn = pressButton(card(), "raise") ?? buttons.find((b) => b.textContent.trim().toLowerCase() === "raise") ?? null;
		const stopBtn = pressButton(card(), "stop") ?? buttons.find((b) => b.textContent.trim().toLowerCase() === "stop") ?? null;
		expect(raiseBtn, "a Raise button").not.toBeNull();
		expect(stopBtn, "a Stop button").not.toBeNull();
		expect(card().querySelector("input"), "a USD input").not.toBeNull();
	});

	it("invokes press with raise and the entered USD amount, or stop", async () => {
		const { card, presses } = await costTargetCard();
		const buttons = card().querySelectorAll("button");
		const raiseBtn = pressButton(card(), "raise") ?? buttons.find((b) => b.textContent.trim().toLowerCase() === "raise") ?? null;
		const input = card().querySelector("input") as FakeElement;
		expect(raiseBtn).not.toBeNull();
		expect(input).not.toBeNull();

		input.value = "5.5";
		input.dispatchEvent({ type: "input" });
		raiseBtn!.click();
		await flush();
		expect(presses).toEqual([{ actionHash: COST_TARGET_ITEM.actionHash, decision: "raise", usd: 5.5 }]);

		const stopBtn = pressButton(card(), "stop") ?? card().querySelectorAll("button").find((b) => b.textContent.trim().toLowerCase() === "stop") ?? null;
		expect(stopBtn).not.toBeNull();
		stopBtn!.click();
		await flush();
		expect(presses).toEqual([
			{ actionHash: COST_TARGET_ITEM.actionHash, decision: "raise", usd: 5.5 },
			{ actionHash: COST_TARGET_ITEM.actionHash, decision: "stop" },
		]);
	});
});

// Attempt 2 RED tests for StartCard UI states ("Starting…", "Already started.", and "full" / "stale" reason rendering).

describe("a start card on the page", () => {
	const START_CARD = {
		version: 1,
		cardId: "card-ui-1",
		name: "ui-worker",
		goal: "Verify start card UI states",
		number: 30,
		secrets: [],
		derivedSecrets: [],
		orchestratorModel: "faux/scripted",
		teamLeadModel: "faux/scripted",
		hash: "hash-ui-1",
	};

	const STUB_GLOBALS = ["document", "location", "history", "sessionStorage", "localStorage", "fetch", "addEventListener", "window"] as const;
	const globalObj = globalThis as Record<string, unknown>;
	const saved = new Map<string, PropertyDescriptor | undefined>();

	function stub(name: (typeof STUB_GLOBALS)[number], value: unknown) {
		if (!saved.has(name)) saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
		Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
	}

	async function flushPage() {
		for (let r = 0; r < 4; r++) {
			for (let t = 0; t < 10; t++) await Promise.resolve();
			const { promise, resolve } = Promise.withResolvers<void>();
			setImmediate(resolve);
			await promise;
		}
	}

	async function mountStartCardPage(onStartCard: (body: Record<string, unknown>) => Promise<Response>) {
		const { vi } = await import("vitest");
		const { readFileSync } = await import("node:fs");
		const { join } = await import("node:path");
		const { idsOf } = await import("../../test_support/web_channel_modules.ts");

		vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
		const allIds = [...idsOf(readFileSync(join(import.meta.dirname, "index.html"), "utf8"))];
		const pageDoc = new FakeDocument(allIds);
		(pageDoc.getElementById("centre") as FakeElement).style.setProperty = () => {};
		const storage = () => {
			const map = new Map<string, string>();
			return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
		};
		let startCards: (typeof START_CARD)[] = [START_CARD];
		stub("document", pageDoc);
		stub("location", { hash: "", pathname: "/", reload() {} });
		stub("history", { replaceState: () => {} });
		stub("sessionStorage", storage());
		(globalThis.sessionStorage as ReturnType<typeof storage>).setItem("priority.pageToken", "test-token");
		stub("localStorage", storage());
		stub("addEventListener", () => {});
		stub("window", { addEventListener: () => {} });
		stub("fetch", async (input: string, init?: RequestInit) => {
			if (input === "/api/state") {
				return new Response(
					JSON.stringify({
						messages: [],
						teamLeads: [],
						attention: [],
						orchestrators: [{ id: "1", name: "chief" }],
						startCards,
						budget: null,
						spend: 0,
						uncounted: [],
						unknownPriceModels: [],
						stoppedAtCostTarget: false,
					}),
					{ status: 200, headers: { "content-type": "application/json" } },
				);
			}
			if (input === "/api/items/closed") return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
			if (input === "/api/board") return new Response('{"channels":[],"threads":[]}', { status: 200, headers: { "content-type": "application/json" } });
			if (input === "/api/start-card") {
				const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
				return onStartCard(body);
			}
			return new Response("{}", { status: 404 });
		});

		vi.resetModules();
		await import("./page_view.js");
		await flushPage();
		return {
			pageDoc,
			itemsEl: () => pageDoc.getElementById("items") as FakeElement,
			setStartCards: (next: (typeof START_CARD)[]) => {
				startCards = next;
			},
		};
	}

	afterEach(async () => {
		const { vi } = await import("vitest");
		vi.useRealTimers();
		vi.resetModules();
		for (const [name, desc] of saved) {
			if (desc === undefined) delete globalObj[name];
			else Object.defineProperty(globalThis, name, desc);
		}
		saved.clear();
	});

	it('shows "Starting…" while the POST /api/start-card request is in-flight', async () => {
		const deferred = Promise.withResolvers<Response>();
		const page = await mountStartCardPage(() => deferred.promise);

		const confirmBtn = () => page.itemsEl().querySelector(".start-card")?.querySelector('button[data-press="confirm"]') ?? null;
		const rejectBtn = () => page.itemsEl().querySelector(".start-card")?.querySelector('button[data-press="reject"]') ?? null;
		expect(confirmBtn()?.textContent).toBe("Confirm");

		confirmBtn()!.click();
		await flushPage();

		expect(confirmBtn()?.textContent).toBe("Starting…");
		expect(confirmBtn()?.disabled).toBe(true);
		expect(rejectBtn()?.disabled).toBe(true);

		page.setStartCards([]);
		deferred.resolve(new Response(JSON.stringify({ outcome: "started" }), { status: 200, headers: { "content-type": "application/json" } }));
		await flushPage();
	});

	it('displays "Already started." safely via textContent when POST /api/start-card returns "already"', async () => {
		const page = await mountStartCardPage(async () => {
			page.setStartCards([]);
			return new Response(JSON.stringify({ outcome: "already" }), { status: 200, headers: { "content-type": "application/json" } });
		});

		const confirmBtn = page.itemsEl().querySelector(".start-card")?.querySelector('button[data-press="confirm"]') ?? null;
		expect(confirmBtn).not.toBeNull();
		confirmBtn!.click();
		await flushPage();

		expect(page.itemsEl().textContent).toContain("Already started.");
	});

	it('displays the returned reason safely via textContent when POST /api/start-card returns "full" or "stale"', async () => {
		const fullReason = 'Max orchestrators reached <img src=x onerror=alert(1)>';
		const staleReason = 'Start card changed <script>alert(1)</script>';
		let nextResponse: { outcome: string; reason: string } = { outcome: "full", reason: fullReason };

		const page = await mountStartCardPage(async () => new Response(JSON.stringify(nextResponse), { status: 200, headers: { "content-type": "application/json" } }));

		page.itemsEl().querySelector(".start-card")?.querySelector('button[data-press="confirm"]')!.click();
		await flushPage();
		expect(page.itemsEl().textContent).toContain(fullReason);
		expect(page.itemsEl().querySelectorAll("img")).toHaveLength(0);

		nextResponse = { outcome: "stale", reason: staleReason };
		page.itemsEl().querySelector(".start-card")?.querySelector('button[data-press="confirm"]')!.click();
		await flushPage();
		expect(page.itemsEl().textContent).toContain(staleReason);
		expect(page.itemsEl().querySelectorAll("script")).toHaveLength(0);
	});
});
