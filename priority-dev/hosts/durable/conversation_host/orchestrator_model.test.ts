import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadAdmitHostInput } from "../test_support/host_modules.ts";
import { startHost } from "./orchestrator_host.ts";
import { stubOllamaNetwork, type OllamaStub } from "../test_support/ollama_stub.ts";
import { DELEGATE_PHRASE, TASK_INTRO } from "../test_support/scripted_model.ts";
import { context, textsOf, waitUntil } from "../test_support/transcript_reader.ts";

// The model switch of slice 2: startHost builds a real Ollama Cloud provider for the model prefix "ollama/".
// The tests stub `fetch`, so they read the built provider through the requests that it sends, and no request leaves the process.

const ORCHESTRATOR_MODEL = "ollama/deepseek-v4-pro:0813";
const TEAM_LEAD_MODEL = "ollama/glm-5.4";
const OLLAMA_CHAT_URL = "https://ollama.com/v1/chat/completions";
const KEY = "test-ollama-key";

type StartOptions = { storeFile: string; model: string; teamLeadModel?: string; models?: never };
type Started = { harness: Harness; orchestratorId: string };

let dir: string;
let stub: OllamaStub;
const open: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "orchestrator-model-"));
	vi.stubEnv("OLLAMA_API_KEY", KEY);
	stub = stubOllamaNetwork();
});

afterEach(async () => {
	stub.restore();
	vi.unstubAllEnvs();
	for (const harness of open.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

async function attempt(overrides: Omit<StartOptions, "storeFile">): Promise<{ host?: Started; error?: string }> {
	// `teamLeadModel` is the new option that slice 2 pins; the cast lets the tests compile before GREEN adds it.
	const options = { storeFile: join(dir, "store.sqlite"), ...overrides } as Parameters<typeof startHost>[0];
	return startHost(options).then(
		(host) => {
			open.push(host.harness);
			return { host };
		},
		(error: unknown) => ({ error: String(error) }),
	);
}

async function ask(host: Started, text: string, requestId: string) {
	const admitHostInput = await loadAdmitHostInput();
	await admitHostInput(host.harness, host.orchestratorId, text, requestId);
}

describe("startHost with an ollama/ model and no `models`", () => {
	it("builds a provider, so the host starts", async () => {
		const { host, error } = await attempt({ model: ORCHESTRATOR_MODEL });
		expect(error).toBeUndefined();
		expect(typeof host?.orchestratorId).toBe("string");
	});

	it("sends the orchestrator's chat request to Ollama Cloud, with the bare model id and the OLLAMA_API_KEY as a Bearer key", async () => {
		const { host, error } = await attempt({ model: ORCHESTRATOR_MODEL });
		expect(error).toBeUndefined();
		await ask(host as Started, "ping", "ollama-1");
		const requests = await waitUntil(async () => stub.requests, (found) => found.length > 0);
		expect(requests.length).toBeGreaterThan(0);
		expect(requests[0]).toMatchObject({ url: OLLAMA_CHAT_URL, authorization: `Bearer ${KEY}`, model: "deepseek-v4-pro:0813" });
	});

	it("gets the orchestrator's answer through that provider", async () => {
		const { host, error } = await attempt({ model: ORCHESTRATOR_MODEL });
		expect(error).toBeUndefined();
		const started = host as Started;
		await ask(started, "ping", "ollama-2");
		const answers = await waitUntil(
			() => textsOf(started.harness, started.orchestratorId, "assistant"),
			(texts) => texts.includes("Heard: ping"),
		);
		expect(answers).toContain("Heard: ping");
	});
});

describe("the team lead model", () => {
	it("runs the team lead on `teamLeadModel`, and the orchestrator on `model`", async () => {
		const { host, error } = await attempt({ model: ORCHESTRATOR_MODEL, teamLeadModel: TEAM_LEAD_MODEL });
		expect(error).toBeUndefined();
		await ask(host as Started, `Please ${DELEGATE_PHRASE} now`, "ollama-4");
		const requests = await waitUntil(
			async () => stub.requests,
			(found) => found.some((request) => request.lastText.startsWith("[Agent result]")),
		);
		const teamLead = requests.filter((request) => request.lastText.startsWith(TASK_INTRO));
		const orchestrator = requests.filter((request) => !request.lastText.startsWith(TASK_INTRO));
		expect(teamLead.length).toBeGreaterThan(0);
		expect(teamLead.every((request) => request.model === "glm-5.4")).toBe(true);
		expect(orchestrator.length).toBeGreaterThan(0);
		expect(orchestrator.every((request) => request.model === "deepseek-v4-pro:0813")).toBe(true);
		expect(requests.every((request) => request.url === OLLAMA_CHAT_URL && request.authorization === `Bearer ${KEY}`)).toBe(true);
	});

	it("runs the team lead on the orchestrator's model when `teamLeadModel` is omitted", async () => {
		const { host, error } = await attempt({ model: ORCHESTRATOR_MODEL });
		expect(error).toBeUndefined();
		await ask(host as Started, `Please ${DELEGATE_PHRASE} now`, "ollama-5");
		const requests = await waitUntil(
			async () => stub.requests,
			(found) => found.some((request) => request.lastText.startsWith("[Agent result]")),
		);
		const teamLead = requests.filter((request) => request.lastText.startsWith(TASK_INTRO));
		expect(teamLead.length).toBeGreaterThan(0);
		expect(teamLead.every((request) => request.model === "deepseek-v4-pro:0813")).toBe(true);
	});

	it("refuses a `teamLeadModel` with an unknown provider prefix", async () => {
		const { host, error } = await attempt({ model: "nvidia/mistralai/mistral-large-4-1t-a52b", teamLeadModel: "nosuchprovider/x" });
		expect(host, "the host must not start").toBeUndefined();
		expect(error).toMatch(/nosuchprovider/);
	});
});

describe("the real providers that remain", () => {
	it("still builds nvidia and openrouter", async () => {
		const nvidia = await attempt({ model: "nvidia/mistralai/mistral-large-4-1t-a52b" });
		expect(nvidia.error).toBeUndefined();
		for (const harness of open.splice(0)) await harness.close(context);
		await rm(join(dir, "store.sqlite"), { force: true });
		const openrouter = await attempt({ model: "openrouter/anthropic/claude-sonnet-4.5" });
		expect(openrouter.error).toBeUndefined();
	});

	it("still throws for an unknown provider prefix", async () => {
		const { host, error } = await attempt({ model: "nosuchprovider/some-model" });
		expect(host, "the host must not start").toBeUndefined();
		expect(error).toMatch(/nosuchprovider/);
	});
});
