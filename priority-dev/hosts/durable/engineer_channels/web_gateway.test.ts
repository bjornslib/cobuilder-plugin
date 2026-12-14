import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeRoute, loadStartOversightHost, STEERABLE_READ_OUTPUT } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { CHILD_ID, CONTINUE_TEXT, sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { type PlannedCall, type SeenStop, steeringModel } from "../test_support/steering_model.ts";
import { context, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import {
	idsNamedBy,
	idsOf,
	loadServeWebPage,
	moduleScriptsOf,
	PAGE_SECTION_IDS,
	relativeImportsOf,
	type WebGateway,
	type WebPageState,
} from "../test_support/web_channel_modules.ts";

// Slice 16, the web page. Each test runs a real node:http gateway on a free port, in front of the oversight host of route R2a on a temp store:
// a fake route, a fake process port, a fake notifier, and the scripted orchestrator model (offline). No test needs the network beyond 127.0.0.1.

const TOKEN = "gateway-token-8d41e6c0a9";
const TASK = "Fix the reader queue";
const ASKED_TEXT = `${CONTINUE_TEXT} Also run the linter.`;
// A real wait: a test that shows no second input has no event to wait for, and the host runs on the real clock.
const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let dir: string;
let storeFile: string;
const harnesses: Harness[] = [];
const gateways: WebGateway[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "web-gateway-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const gateway of gateways.splice(0)) await gateway.close();
	for (const harness of harnesses.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

/** One host with one started team lead, and the gateway in front of it. `plan` says what the orchestrator does for a stop. */
async function openGateway(plan: (stop: SeenStop, index: number) => PlannedCall = () => undefined) {
	const startOversightHost = await loadStartOversightHost();
	const serveWebPage = await loadServeWebPage();
	const model = steeringModel(plan);
	const { port } = fakeProcessPort({ [TEAM_LEAD_FILE]: sessionTextAt() }, structuredClone(STEERABLE_READ_OUTPUT));
	const fake = fakeRoute();
	const notifications = await fakeNotifier(storeFile);
	const host = await startOversightHost({ storeFile, model: SCRIPTED_MODEL, models: model.models, route: fake.route, ports: port, notifier: notifications.notifier });
	harnesses.push(host.harness);
	await host.startTeamLead(TASK);
	const gateway = await serveWebPage({ host, storeFile, token: TOKEN, port: 0 });
	gateways.push(gateway);
	const base = `http://127.0.0.1:${gateway.port}`;
	return { host, fake, gateway, base, model };
}

type Opened = Awaited<ReturnType<typeof openGateway>>;

const bearer = (token: string = TOKEN) => ({ authorization: `Bearer ${token}` });

async function getState(o: Opened): Promise<WebPageState> {
	const res = await fetch(`${o.base}/api/state`, { headers: bearer() });
	expect(res.status).toBe(200);
	return (await res.json()) as WebPageState;
}

function postAnswer(o: Opened, body: object, headers: Record<string, string> = bearer()): Promise<Response> {
	return fetch(`${o.base}/api/answer`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
}

/** The inputs of the orchestrator that hold `text`. */
const inputsWith = (o: Opened, text: string) => textsOf(o.host.harness, o.host.orchestratorId, "user").then((texts) => texts.filter((input) => input.includes(text)));

describe("serveWebPage", () => {
	it("listens on 127.0.0.1 by default, on the port that it reports", async () => {
		const o = await openGateway();
		expect(o.gateway.port).toBeGreaterThan(0);
		expect(o.gateway.url).toBe(`http://127.0.0.1:${o.gateway.port}/`);
	});
});

describe("GET / serves the page", () => {
	it("gives the HTML of the page, which loads a module script that the gateway also serves", async () => {
		const o = await openGateway();
		const res = await fetch(`${o.base}/`);
		expect(res.status).toBe(200);
		expect(res.headers.get("content-type")).toMatch(/text\/html/);
		const html = await res.text();
		const scripts = moduleScriptsOf(html);
		expect(scripts.length).toBeGreaterThanOrEqual(1);
		for (const src of scripts) {
			const script = await fetch(new URL(src, `${o.base}/`));
			expect(script.status, src).toBe(200);
			expect(script.headers.get("content-type"), src).toMatch(/javascript/);
		}
	});

	it("holds the sections of the ui-spec, and a one-row text area for the chat", async () => {
		const o = await openGateway();
		const html = await (await fetch(`${o.base}/`)).text();
		const ids = idsOf(html);
		for (const id of PAGE_SECTION_IDS) expect(ids.has(id), `the page has an element with id "${id}"`).toBe(true);
		expect(html).toMatch(/<textarea\b[^>]*\brows\s*=\s*["']1["']/);
	});

	it("has an element for every id that its scripts name, and never holds the token", async () => {
		const o = await openGateway();
		const html = await (await fetch(`${o.base}/`)).text();
		expect(html).not.toContain(TOKEN);
		const ids = idsOf(html);
		const queue = moduleScriptsOf(html).map((src) => new URL(src, `${o.base}/`).href);
		const seen = new Set<string>();
		const named: string[] = [];
		while (queue.length > 0) {
			const href = queue.shift() as string;
			if (seen.has(href)) continue;
			seen.add(href);
			const res = await fetch(href);
			expect(res.status, href).toBe(200);
			const script = await res.text();
			expect(script, href).not.toContain(TOKEN);
			named.push(...idsNamedBy(script));
			queue.push(...relativeImportsOf(script).map((specifier) => new URL(specifier, href).href));
		}
		expect(named.length, "the scripts name the elements that they fill").toBeGreaterThan(0);
		expect(named.filter((id) => !ids.has(id))).toEqual([]);
	});

	it("serves nothing outside the page folder", async () => {
		const o = await openGateway();
		for (const path of ["/%2e%2e/web_channel.ts", "/..%2fweb_gateway.ts", "/%2e%2e/%2e%2e/package.json"]) {
			const res = await fetch(`${o.base}${path}`);
			expect(res.status, path).not.toBe(200);
		}
	});
});

describe("GET /api/state", () => {
	it("refuses a request without the token, or with a wrong one: 401", async () => {
		const o = await openGateway();
		expect((await fetch(`${o.base}/api/state`)).status).toBe(401);
		expect((await fetch(`${o.base}/api/state`, { headers: bearer("gateway-token-0000000000") })).status).toBe(401);
	});

	it("gives JSON with the messages, the team leads that the host started, and the open attention items", async () => {
		const o = await openGateway();
		const state = await getState(o);
		expect(Array.isArray(state.messages)).toBe(true);
		expect(state.attention).toEqual([]);
		expect(state.teamLeads).toEqual([expect.objectContaining({ id: CHILD_ID, task: TASK, openItems: 0 })]);
		expect(["needs you", "working", "done", "lost link"]).toContain(state.teamLeads[0]?.status);
	});

	it("holds an answer of the engineer after a POST, and the answer of the orchestrator after it", async () => {
		const o = await openGateway();
		await postAnswer(o, { text: "What is the team lead doing now?", requestId: "page-1" });
		const state = await waitUntil(
			() => getState(o),
			(found) => found.messages.some((message) => /orchestrator/.test(message.kind)),
		);
		const engineer = state.messages.filter((message) => message.kind === "engineer");
		expect(engineer).toHaveLength(1);
		expect(engineer[0]?.text).toContain("What is the team lead doing now?");
		expect(typeof engineer[0]?.time).toBe("number");
		expect(typeof engineer[0]?.sender).toBe("string");
		const orchestrator = state.messages.filter((message) => /orchestrator/.test(message.kind));
		expect(orchestrator.map((message) => message.text)).toContain("Heard");
	});

	it("never shows a child reading as a message of the engineer", async () => {
		const o = await openGateway();
		await o.fake.stop("m4");
		const state = await waitUntil(
			() => getState(o),
			(found) => found.messages.some((message) => message.text === "Stop noted"),
		);
		expect(state.messages.filter((message) => message.kind === "engineer")).toEqual([]);
	});

	it("lists an attention item that the steer gate opened, with the steer text, a reason, a number, and a time, and counts it on the team lead", async () => {
		const o = await openGateway((stop) => ({
			name: "steer_team_lead",
			args: { childId: stop.childId, text: ASKED_TEXT, followsD1: true, stepIds: [1], readingHash: stop.readingHash },
		}));
		await o.fake.stop("m4");
		const state = await waitUntil(
			() => getState(o),
			(found) => found.attention.length >= 1,
		);
		expect(state.attention).toEqual([expect.objectContaining({ childId: CHILD_ID, verdict: "ASK", level: "N1", text: ASKED_TEXT, number: 1 })]);
		const [item] = state.attention;
		expect(typeof item?.ruleId).toBe("string");
		expect(typeof item?.actionHash).toBe("string");
		expect(typeof item?.readingHash).toBe("string");
		expect(item?.reason.length).toBeGreaterThan(0);
		expect(typeof item?.time).toBe("number");
		expect(state.teamLeads).toEqual([expect.objectContaining({ id: CHILD_ID, openItems: 1, status: "needs you" })]);
	});
});

describe("POST /api/answer", () => {
	it("gives the orchestrator exactly one input that holds the text", async () => {
		const o = await openGateway();
		const res = await postAnswer(o, { text: "Keep the marks in the session store.", requestId: "page-2" });
		expect(res.ok).toBe(true);
		const inputs = await waitUntil(
			() => inputsWith(o, "Keep the marks in the session store."),
			(found) => found.length >= 1,
		);
		await settle(200);
		expect(await inputsWith(o, "Keep the marks in the session store.")).toHaveLength(1);
		expect(inputs).toHaveLength(1);
	});

	it("names the team lead in the input when the answer names a childId", async () => {
		const o = await openGateway();
		await postAnswer(o, { text: "Stop after the tests pass.", requestId: "page-3", childId: CHILD_ID });
		const inputs = await waitUntil(
			() => inputsWith(o, "Stop after the tests pass."),
			(found) => found.length >= 1,
		);
		expect(inputs[0]).toContain(CHILD_ID);
	});

	it("admits nothing for a repeat of the same requestId (a retry of the page)", async () => {
		const o = await openGateway();
		await postAnswer(o, { text: "Run the linter first.", requestId: "page-4" });
		await waitUntil(
			() => inputsWith(o, "Run the linter first."),
			(found) => found.length >= 1,
		);
		await postAnswer(o, { text: "Run the linter first.", requestId: "page-4" });
		await settle(400);
		expect(await inputsWith(o, "Run the linter first.")).toHaveLength(1);
		const state = await getState(o);
		expect(state.messages.filter((message) => message.kind === "engineer")).toHaveLength(1);
	});

	it("refuses an answer without the token, or with a wrong one: 401, and no input", async () => {
		const o = await openGateway();
		expect((await postAnswer(o, { text: "Delete the branch.", requestId: "page-5" }, {})).status).toBe(401);
		expect((await postAnswer(o, { text: "Delete the branch.", requestId: "page-6" }, bearer("gateway-token-0000000000"))).status).toBe(401);
		await settle(300);
		expect(await inputsWith(o, "Delete the branch.")).toEqual([]);
	});

	it("admits nothing for a blank text", async () => {
		const o = await openGateway();
		const res = await postAnswer(o, { text: "   ", requestId: "page-7" });
		expect(res.ok).toBe(false);
		await settle(300);
		expect(await textsOf(o.host.harness, o.host.orchestratorId, "user")).toEqual([]);
	});
});
