import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDocument, FakeElement } from "../../test_support/fake_page_document.ts";

// openrig-borrowings slice 30, the team file button and dialog (interaction-design.md 3.2 and 5.5, ui-spec.jsonc "TeamFileButton" and "TeamFileDialog").
// The entry script `page_view.js` runs on a fake document that holds the tree of index.html, with a stubbed fetch. So the tests do not care whether the
// button and the dialog stand in index.html or are built by a script.

const PAGE_DIR = import.meta.dirname;
const FAULT = 'Line 9: the field "policy" is not allowed in a team file.';
const HOSTILE = 'Line 9: the field "<img src=x onerror=alert(1)>" is not allowed in a team file.';
const FILE_TEXT = "version: 1\nname: fix-one-test\ngoal: Fix the failing test.\npolicy: x\n";
const HTML_WAYS = ["innerHTML", "outerHTML"] as const;

/** The elements, attributes, and texts of index.html, in a fake document. */
function pageDocument(): FakeDocument {
	const doc = new FakeDocument();
	const html = readFileSync(join(PAGE_DIR, "index.html"), "utf8");
	const stack: FakeElement[] = [doc.body];
	const body = html.slice(html.indexOf("<body>") + "<body>".length, html.indexOf("</body>")).replace(/<!--[\s\S]*?-->/g, "");
	for (const [, close, tag, attributes, text] of body.matchAll(/<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|[^">])*)>|([^<]+)/g)) {
		const parent = stack.at(-1) as FakeElement;
		if (text !== undefined) {
			if (text.trim() !== "") parent.append(text);
		} else if (close === "/") stack.pop();
		else {
			const node = doc.createElement(tag as string);
			for (const [, name, value = ""] of (attributes as string).matchAll(/([\w-]+)(?:="([^"]*)")?/g)) {
				node.setAttribute(name as string, value);
				if (name === "type") node.type = value;
				if (name === "hidden") node.hidden = true;
				if (name === "disabled") node.disabled = true;
			}
			parent.append(node);
			if (!["input", "br", "img", "meta", "link", "hr"].includes((tag as string).toLowerCase())) stack.push(node);
		}
	}
	return doc;
}

type Listener = (event: object) => void;
type Sent = { path: string; method: string; authorization: string; body: string };
const GLOBALS = ["document", "location", "history", "sessionStorage", "localStorage", "fetch", "addEventListener", "window"] as const;
const holder = globalThis as Record<string, unknown>;
const saved = new Map<string, PropertyDescriptor | undefined>();
const proto = FakeElement.prototype as unknown as Record<string, unknown>;

let doc: FakeDocument;
let sent: Sent[];
let htmlWritten: string[];
let answer: () => Promise<{ status: number; body: object }>;
let hostUp: boolean;

function stub(name: (typeof GLOBALS)[number], value: unknown): void {
	if (!saved.has(name)) saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
	Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

const storage = (initial: Record<string, string> = {}) => {
	const items = new Map(Object.entries(initial));
	return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
};

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval", "Date"] });
	doc = pageDocument();
	(doc.getElementById("centre") as FakeElement).style.setProperty = () => {};
	sent = [];
	htmlWritten = [];
	hostUp = true;
	answer = async () => ({ status: 400, body: { error: FAULT } });
	// The dialog methods of a browser, and a record of every way to write a text as HTML.
	proto.showModal = function (this: FakeElement) {
		this.setAttribute("open", "");
	};
	proto.close = function (this: FakeElement) {
		if (!this.hasAttribute("open")) return;
		this.removeAttribute("open");
		this.dispatchEvent({ type: "close" });
	};
	for (const way of HTML_WAYS) Object.defineProperty(proto, way, { configurable: true, get: () => "", set: (html: string) => void htmlWritten.push(String(html)) });
	proto.insertAdjacentHTML = (_where: string, html: string) => void htmlWritten.push(html);
	const listen = (_type: string, _listener: Listener) => {};
	stub("document", doc);
	stub("location", { hash: "", pathname: "/", reload() {} });
	stub("history", { replaceState() {} });
	stub("sessionStorage", storage({ "priority.pageToken": "token-1" }));
	stub("localStorage", storage());
	stub("addEventListener", listen);
	stub("window", { addEventListener: listen });
	stub("fetch", async (path: string, init: { method?: string; headers?: Record<string, string>; body?: BodyInit } = {}) => {
		if (path === "/api/state") {
			if (!hostUp) throw new Error("no answer");
			return { ok: true, status: 200, json: async () => ({ messages: [], teamLeads: [], attention: [] }) };
		}
		// The board poll is not of this slice.
		if (!path.startsWith("/api/team-file")) return { ok: false, status: 404, json: async () => ({}) };
		sent.push({ path, method: init.method ?? "GET", authorization: init.headers?.authorization ?? "", body: init.body === undefined ? "" : await new Response(init.body).text() });
		const { status, body } = await answer();
		return { ok: status < 300, status, json: async () => body };
	});
});

afterEach(() => {
	vi.useRealTimers();
	vi.resetModules();
	for (const way of [...HTML_WAYS, "insertAdjacentHTML", "showModal", "close"]) delete proto[way];
	for (const [name, descriptor] of saved) {
		if (descriptor === undefined) delete holder[name];
		else Object.defineProperty(globalThis, name, descriptor);
	}
	saved.clear();
});

/** Let each pending read and answer settle. */
async function flush(): Promise<void> {
	for (let round = 0; round < 5; round++) {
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

const all = () => doc.body.querySelectorAll("button").concat(doc.body.querySelectorAll("input"), doc.body.querySelectorAll("dialog"));
const buttons = (within: FakeElement = doc.body) => within.querySelectorAll("button");

function teamFileButton(): FakeElement {
	const found = buttons().find((button) => /Start from a team file|Reading the file/.test(button.textContent));
	expect(found, 'the page has a "Start from a team file" button').toBeDefined();
	return found as FakeElement;
}

function fileInput(): FakeElement {
	const found = all().find((node) => node.tagName === "INPUT" && node.type === "file");
	expect(found, "the page has a file field").toBeDefined();
	return found as FakeElement;
}

function dialog(): FakeElement {
	const found = doc.body.querySelector("dialog");
	expect(found, "the page has a dialog").not.toBeNull();
	return found as FakeElement;
}

const isOpen = () => doc.body.querySelector("dialog")?.hasAttribute("open") === true;
const alerts = () => (isOpen() ? dialog().querySelectorAll('[role="alert"]').filter((node) => !node.hidden) : []);

/** The person picks a file of this name and text. */
async function pick(name = "deploy-all.yaml", text = FILE_TEXT): Promise<void> {
	const input = fileInput();
	input.value = `C:\\fakepath\\${name}`;
	Object.assign(input, { files: [new File([text], name)] });
	input.dispatchEvent({ type: "change" });
	await flush();
}

describe("the team file button", () => {
	it("stands in the team lead column, above the rows, and opens a hidden file field", async () => {
		await openPage();
		const column = doc.getElementById("team-leads") as FakeElement;
		const button = teamFileButton();
		expect(column.contains(button)).toBe(true);
		const order = column.querySelectorAll("button").concat(column.querySelectorAll("div"));
		expect(order.length).toBeGreaterThan(1);
		const placeOf = (node: FakeElement) => {
			let at: FakeElement = node;
			while (at.parent !== null && at.parent !== column) at = at.parent;
			return column.children.indexOf(at);
		};
		expect(placeOf(button)).toBeLessThan(placeOf(doc.getElementById("lead-list") as FakeElement));
		const input = fileInput();
		expect(input.hidden).toBe(true);
		let opened = 0;
		input.addEventListener("click", () => opened++);
		button.click();
		expect(opened).toBe(1);
		expect(isOpen()).toBe(false);
	});

	it("is inert when the host is down, and usable when it is up", async () => {
		await openPage();
		expect(teamFileButton().disabled).toBe(false);
		hostUp = false;
		await vi.advanceTimersByTimeAsync(30_000);
		expect(teamFileButton().disabled).toBe(true);
	});

	it('reads "Reading the file" and is inert until the host answers', async () => {
		const held = Promise.withResolvers<{ status: number; body: object }>();
		answer = () => held.promise;
		await openPage();
		await pick();
		expect(teamFileButton().textContent).toContain("Reading the file");
		expect(teamFileButton().disabled).toBe(true);
		held.resolve({ status: 400, body: { error: FAULT } });
		await flush();
		expect(teamFileButton().textContent).toContain("Start from a team file");
		expect(teamFileButton().disabled).toBe(false);
	});
});

describe("the dialog of a refused file", () => {
	it("sends the text of the file with the page token, and shows the exact reason as an alert", async () => {
		await openPage();
		expect(isOpen()).toBe(false);
		await pick();
		expect(sent).toEqual([{ path: "/api/team-file", method: "POST", authorization: "Bearer token-1", body: FILE_TEXT }]);
		expect(isOpen()).toBe(true);
		expect(alerts()).toHaveLength(1);
		expect(alerts()[0]?.textContent).toContain("The file did not load.");
		expect(alerts()[0]?.textContent).toContain(FAULT);
		expect(dialog().textContent).toContain("deploy-all.yaml");
		expect(buttons(dialog()).map((button) => button.textContent)).not.toContain("Start this job");
		expect(doc.activeElement?.textContent).toContain("deploy-all.yaml");
	});

	it("shows markup of the reason as text, and never writes it as HTML", async () => {
		answer = async () => ({ status: 400, body: { error: HOSTILE } });
		await openPage();
		await pick('<img src=x onerror="alert(2)">.yaml');
		expect(alerts()[0]?.textContent).toContain(HOSTILE);
		expect(dialog().textContent).toContain('<img src=x onerror="alert(2)">.yaml');
		expect(htmlWritten.filter((html) => html.includes("onerror"))).toEqual([]);
		expect(doc.body.querySelectorAll("img")).toEqual([]);
	});

	it("closes with Close, gives the focus back to the button, and reads the same file again with the new reason only", async () => {
		await openPage();
		await pick();
		expect(fileInput().value).toBe("");
		const close = buttons(dialog()).find((button) => button.textContent.includes("Close"));
		expect(close).toBeDefined();
		close?.click();
		await flush();
		expect(isOpen()).toBe(false);
		expect(doc.activeElement).toBe(teamFileButton());
		answer = async () => ({ status: 400, body: { error: "Line 4: the goal holds a secret: word." } });
		await pick();
		expect(sent).toHaveLength(2);
		expect(alerts()).toHaveLength(1);
		expect(dialog().textContent).toContain("Line 4: the goal holds a secret: word.");
		expect(dialog().textContent).not.toContain(FAULT);
	});

	it("shows the reason for a file that is too large", async () => {
		answer = async () => ({ status: 413, body: { error: "A team file holds at most 65536 bytes." } });
		await openPage();
		await pick();
		expect(alerts()[0]?.textContent).toContain("A team file holds at most 65536 bytes.");
	});

	it("gives way to the page gate when the host refuses the token", async () => {
		await openPage();
		await pick();
		expect(isOpen()).toBe(true);
		answer = async () => ({ status: 401, body: { error: "The host refused this page." } });
		await pick();
		expect((doc.getElementById("page-gate") as FakeElement).hidden).toBe(false);
		expect(isOpen()).toBe(false);
	});
});

// openrig-borrowings slice 31: the card of a good file, and its one press (interaction-design.md "TeamFileDialog").

const CARD = { hash: "a1b2", name: "fix-one-test", description: "One team lead fixes one failing test.", goal: "Fix the failing test.", repo: "example-owner/example-repo", token: "GITHUB_PERSONAL_ACCESS_TOKEN", secrets: ["TEST_API_TOKEN"], model: "openrouter/example-model", modelFrom: "team file" };
const button = (label: string) => buttons(dialog()).find((found) => found.textContent === label);
const confirms = () => sent.filter((request) => request.path === "/api/team-file/confirm");

async function openCard(card: object = CARD): Promise<void> {
	answer = async () => ({ status: 200, body: { card } });
	await openPage();
	await pick();
}

describe("the card of a good file", () => {
	it("shows each name and the whole goal, puts the focus on the title, and sends no confirm on its own", async () => {
		await openCard();
		const shown = dialog().textContent;
		for (const part of [CARD.description, CARD.goal, CARD.repo, CARD.token, "TEST_API_TOKEN", CARD.model, CARD.hash]) expect(shown).toContain(part);
		expect(doc.activeElement?.textContent).toContain(CARD.name);
		expect(confirms()).toEqual([]);
	});

	it("starts once: the button and Close are inert until the host answers, and then the job shows", async () => {
		await openCard();
		const held = Promise.withResolvers<{ status: number; body: object }>();
		answer = () => held.promise;
		const start = button("Start this job") as FakeElement;
		start.click();
		start.click();
		await flush();
		expect(start.textContent).toBe("Starting…");
		(doc.getElementById("team-file-close") as FakeElement).click();
		expect(isOpen()).toBe(true);
		held.resolve({ status: 200, body: { childId: "tl-7" } });
		await flush();
		expect(confirms().map((request) => JSON.parse(request.body))).toEqual([{ text: FILE_TEXT, hash: CARD.hash }]);
		expect(dialog().textContent).toContain("The team lead tl-7 is working.");
		expect(button("Start this job")).toBeUndefined();
		button("Show tl-7")?.click();
		expect(isOpen()).toBe(false);
	});

	it("shows the reason of a refused start, and offers no second start of that card", async () => {
		await openCard();
		answer = async () => ({ status: 409, body: { error: "The file text no longer matches the hash of this card." } });
		button("Start this job")?.click();
		await flush();
		expect(alerts()[0]?.textContent).toContain("The job did not start.");
		expect(alerts()[0]?.textContent).toContain("no longer matches the hash");
		expect(button("Start this job")).toBeUndefined();
		expect(button("Choose the file again")).toBeDefined();
	});

	it("says to check the team leads when the host does not answer a start", async () => {
		await openCard();
		answer = async () => {
			throw new Error("no answer");
		};
		button("Start this job")?.click();
		await flush();
		expect(alerts()[0]?.textContent).toContain("Check the team leads before you press again.");
		expect(buttons(dialog()).map((found) => found.textContent)).toEqual(["Close"]);
	});
});
