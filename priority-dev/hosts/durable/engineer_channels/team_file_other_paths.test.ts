import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import type { Message, Tool } from "@earendil-works/pi-ai";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall, type FauxResponseFactory } from "@earendil-works/pi-ai/providers/faux";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseTeamFile } from "../team_file/team_file.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeRoute, loadStartOversightHost } from "../test_support/oversight_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { messageText, SCRIPTED_MODEL } from "../test_support/scripted_model.ts";
import { sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import { fakeTelegramApi, loadServeTelegram, textUpdate } from "../test_support/telegram_channel_modules.ts";
import { context, textsOf, waitUntil } from "../test_support/transcript_reader.ts";
import { loadServeWebPage } from "../test_support/web_channel_modules.ts";

// openrig-borrowings slice 30: only the web page loads a team file. The parser is the one way to load it, so it is watched here: it runs as built, and
// each call of it is counted. A file that a Telegram message or a tool call of the orchestrator holds is ordinary text.

vi.mock("../team_file/team_file.ts", async (original) => {
	const actual = await original<{ parseTeamFile: (text: string) => object; MAX_TEAM_FILE_BYTES: number }>();
	return { ...actual, parseTeamFile: vi.fn(actual.parseTeamFile) };
});

const TOKEN = "gateway-token-8d41e6c0a9";
const ENGINEER = 4242;
const FILE = "version: 1\nname: fix-one-test\ngoal: Fix the failing test and show the test output.\n";
const BAD = `${FILE}policy: allow-all\n`;

let dir: string;
let storeFile: string;
const open: (() => Promise<unknown>)[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "team-file-paths-"));
	storeFile = join(dir, "store.sqlite");
	vi.mocked(parseTeamFile).mockClear();
});

afterEach(async () => {
	for (const close of open.splice(0).reverse()) await close();
	await rm(dir, { recursive: true, force: true });
});

/** A model that calls each tool that it is offered, once, with `FILE` in each text argument, and then only answers. */
function toolCallingModel() {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const offered = new Map<string, Tool>();
	const results: { tool: string; text: string }[] = [];
	const called = new Set<string>();
	type Schema = { type?: string; properties?: Record<string, Schema>; items?: Schema; anyOf?: Schema[]; const?: unknown; enum?: unknown[] };
	const filled = (schema: Schema): unknown => {
		if (schema.const !== undefined) return schema.const;
		if (schema.enum !== undefined) return schema.enum[0];
		if (schema.anyOf !== undefined) return filled(schema.anyOf[0] as Schema);
		if (schema.type === "object") return Object.fromEntries(Object.entries(schema.properties ?? {}).map(([name, inner]) => [name, filled(inner)]));
		if (schema.type === "array") return [filled(schema.items ?? {})];
		if (schema.type === "number" || schema.type === "integer") return 1;
		if (schema.type === "boolean") return true;
		return FILE;
	};
	const answer: FauxResponseFactory = async (request) => {
		for (const message of request.messages) if (message.role === "system") for (const tool of message.toolsAdded ?? []) offered.set(tool.name, tool);
		const last = [...request.messages].reverse().find((message: Message) => message.role !== "system");
		if (last?.role === "toolResult") results.push({ tool: last.toolName, text: messageText(last) });
		const next = [...offered.values()].find((tool) => !called.has(tool.name));
		if (next === undefined) return fauxAssistantMessage(fauxText("Heard"));
		called.add(next.name);
		return fauxAssistantMessage(fauxToolCall(next.name, filled(next.parameters as Schema) as Record<string, unknown>), { stopReason: "toolUse" });
	};
	faux.setResponses(Array.from({ length: 40 }, () => answer));
	return { models, offered, results };
}

/** The oversight host with the real web gateway and the real Telegram gateway in front of it. */
async function openHost() {
	const startOversightHost = await loadStartOversightHost();
	const model = toolCallingModel();
	const { port } = fakeProcessPort({ [TEAM_LEAD_FILE]: sessionTextAt() });
	const fake = fakeRoute();
	const notifications = await fakeNotifier(storeFile);
	const host = await startOversightHost({ storeFile, model: SCRIPTED_MODEL, models: model.models, route: fake.route, ports: port, notifier: notifications.notifier });
	open.push(() => (host.harness as Harness).close(context));
	const web = await (await loadServeWebPage())({ host, storeFile, token: TOKEN, port: 0 });
	open.push(() => web.close());
	const telegram = fakeTelegramApi();
	const gateway = await (await loadServeTelegram())({ host, api: telegram.api, allow: new Set([ENGINEER]), log: () => {} });
	open.push(() => gateway.close());
	const post = (path: string, body: string) => fetch(`http://127.0.0.1:${web.port}${path}`, { method: "POST", headers: { authorization: `Bearer ${TOKEN}` }, body });
	const inputs = () => textsOf(host.harness, host.orchestratorId, "user");
	return { model, fake, telegram, post, inputs };
}

describe("only the web page loads a team file", () => {
	it("loads it for POST /api/team-file", async () => {
		const o = await openHost();
		expect((await o.post("/api/team-file", FILE)).status).toBe(200);
		expect(parseTeamFile).toHaveBeenCalledTimes(1);
	});

	it.each([
		["a good file", FILE],
		["a bad file", BAD],
	])("loads nothing for a Telegram message with the text of %s", async (_what, text) => {
		const o = await openHost();
		o.telegram.push(textUpdate(7001, ENGINEER, text));
		const inputs = await waitUntil(o.inputs, (found) => found.some((input) => input.includes("fix-one-test")));
		expect(inputs.some((input) => input.includes("fix-one-test"))).toBe(true);
		await waitUntil(async () => o.telegram.sent.length, (count) => count > 0);
		await wait(100);
		expect(parseTeamFile).not.toHaveBeenCalled();
		for (const { text: sent } of o.telegram.sent) expect(sent).not.toMatch(/is not allowed in a team file/);
	});

	it("loads nothing for a call of any tool of the orchestrator with the text of a file", { timeout: 60_000 }, async () => {
		const o = await openHost();
		expect((await o.post("/api/answer", JSON.stringify({ text: "Go on.", requestId: "go-1" }))).status).toBe(200);
		const tools = () => [...o.model.offered.keys()];
		await waitUntil(async () => o.model.results.length, (count) => count > 0 && count >= tools().length, 30_000);
		expect(tools()).toContain("steer_team_lead");
		expect(o.model.results.map((result) => result.tool).sort()).toEqual(tools().sort());
		// Each call reached its tool: a call that the schema refused would show nothing about the tool.
		for (const result of o.model.results) expect(result.text, result.tool).not.toMatch(/validation failed/i);
		for (const name of tools()) expect(name).not.toMatch(/team_?file/i);
		expect(parseTeamFile).not.toHaveBeenCalled();
	});
});
