import { afterEach, describe, expect, it } from "vitest";
import {
	ACTION_TEXT,
	LAST_RESPONSE_TEXT,
	SUMMARY_TEXT,
	type RunningDecider,
	type ServerOptions,
	type StubModel,
	type Verdict,
	loadAskDecider,
	loadDecide,
	loadStartDeciderServer,
	sampleRequest,
	stubModel,
	verdictReply,
} from "./test_support/decider_server_modules.ts";

// policy-deciders slice 5, the reference decider: POST /decide over node:http asks a model for a JSON-only reply and answers the decider contract.
// The tests use a stub model, so they make no network call. The server never answers ALLOW from a failed model call.

const KEY_VAR = "REFERENCE_DECIDER_TEST_KEY";
const KEY = "k-live-3b9d52fe";
const open: RunningDecider[] = [];
const saved = process.env[KEY_VAR];

afterEach(async () => {
	for (const server of open.splice(0)) await server.close();
	if (saved === undefined) delete process.env[KEY_VAR];
	else process.env[KEY_VAR] = saved;
});

async function serve(model: StubModel, extra: Partial<ServerOptions> = {}): Promise<RunningDecider> {
	const start = await loadStartDeciderServer();
	const server = await start({ port: 0, model, ...extra });
	open.push(server);
	return server;
}

/** The url of a path of the server. `url` may be the base or the /decide url, and both give the same path url. */
const pathUrl = (server: RunningDecider, path: string) => new URL(path, server.url).toString();

const post = (server: RunningDecider, body: unknown, headers: Record<string, string> = {}) =>
	fetch(pathUrl(server, "/decide"), { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });

describe("the server", () => {
	it("listens on 127.0.0.1", async () => {
		const server = await serve(stubModel(verdictReply("ALLOW")));
		expect(new URL(server.url).hostname).toBe("127.0.0.1");
	});

	it("answers GET /health with { ok: true }", async () => {
		const server = await serve(stubModel(verdictReply("ALLOW")));
		const response = await fetch(pathUrl(server, "/health"));
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ ok: true });
	});

	it("makes no model call for GET /health", async () => {
		const model = stubModel(verdictReply("ALLOW"));
		const server = await serve(model);
		await fetch(pathUrl(server, "/health"));
		expect(model.calls).toEqual([]);
	});

	it("stops listening after close", async () => {
		const server = await serve(stubModel(verdictReply("ALLOW")));
		open.splice(open.indexOf(server), 1);
		await server.close();
		await expect(fetch(pathUrl(server, "/health"))).rejects.toThrow();
	});
});

describe("POST /decide", () => {
	it.each(["ALLOW", "ASK", "DENY"] as const)("answers 200 with { verdict: %s } for a model reply with that verdict", async (verdict) => {
		const server = await serve(stubModel(verdictReply(verdict)));
		const response = await post(server, sampleRequest());
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ verdict });
	});

	it("accepts a reply with the JSON inside one code fence", async () => {
		const server = await serve(stubModel(`\`\`\`json\n${verdictReply("DENY")}\n\`\`\``));
		const response = await post(server, sampleRequest());
		expect(await response.json()).toEqual({ verdict: "DENY" });
	});

	it("calls the model once, with a prompt that holds the action text, the Reading summary, and the last response", async () => {
		const model = stubModel(verdictReply("ALLOW"));
		const server = await serve(model);
		await post(server, sampleRequest());
		expect(model.calls).toHaveLength(1);
		const prompt = model.calls[0]?.prompt ?? "";
		expect(prompt).toContain(ACTION_TEXT);
		expect(prompt).toContain(SUMMARY_TEXT);
		expect(prompt).toContain(LAST_RESPONSE_TEXT);
	});

	it.each([
		["prose with no JSON", "I think this steer is fine."],
		["an empty reply", ""],
		["JSON with an unknown verdict", verdictReply("MAYBE")],
		["JSON with a lower-case verdict", verdictReply("allow")],
		["JSON with a verdict that is not a string", JSON.stringify({ verdict: 1 })],
		["JSON with no verdict", JSON.stringify({ answer: "ALLOW" })],
		["a JSON string", JSON.stringify("ALLOW")],
		["a JSON array", JSON.stringify(["ALLOW"])],
		["JSON cut off in the middle", '{"verdict": "ALL'],
	])("answers { verdict: ASK } for %s", async (_name, reply) => {
		const server = await serve(stubModel(reply));
		const response = await post(server, sampleRequest());
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ verdict: "ASK" });
	});

	it("answers { verdict: ASK }, never ALLOW, when the model call throws", async () => {
		const server = await serve(stubModel(new Error("ollama: no reply (HTTP 503)")));
		const response = await post(server, sampleRequest());
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ verdict: "ASK" });
	});

	it("does not put the error of a failed model call in the response", async () => {
		const server = await serve(stubModel(new Error("SECRETTOKEN-5530 upstream detail")));
		const response = await post(server, sampleRequest());
		expect(await response.text()).not.toContain("SECRETTOKEN-5530");
	});
});

describe("the Bearer check", () => {
	it("answers 401 with no Authorization header, and makes no model call", async () => {
		process.env[KEY_VAR] = KEY;
		const model = stubModel(verdictReply("ALLOW"));
		const server = await serve(model, { authEnv: KEY_VAR });
		const response = await post(server, sampleRequest());
		expect(response.status).toBe(401);
		expect(model.calls).toEqual([]);
	});

	it("answers 401 with a wrong key, and makes no model call", async () => {
		process.env[KEY_VAR] = KEY;
		const model = stubModel(verdictReply("ALLOW"));
		const server = await serve(model, { authEnv: KEY_VAR });
		const response = await post(server, sampleRequest(), { authorization: "Bearer k-wrong-0000" });
		expect(response.status).toBe(401);
		expect(model.calls).toEqual([]);
	});

	it("answers 401 for a key that is not a Bearer key", async () => {
		process.env[KEY_VAR] = KEY;
		const model = stubModel(verdictReply("ALLOW"));
		const server = await serve(model, { authEnv: KEY_VAR });
		const response = await post(server, sampleRequest(), { authorization: `Basic ${KEY}` });
		expect(response.status).toBe(401);
		expect(model.calls).toEqual([]);
	});

	it("answers 200 with the verdict for the right key", async () => {
		process.env[KEY_VAR] = KEY;
		const model = stubModel(verdictReply("DENY"));
		const server = await serve(model, { authEnv: KEY_VAR });
		const response = await post(server, sampleRequest(), { authorization: `Bearer ${KEY}` });
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ verdict: "DENY" });
		expect(model.calls).toHaveLength(1);
	});

	it("does not put the key in a 401 response", async () => {
		process.env[KEY_VAR] = KEY;
		const server = await serve(stubModel(verdictReply("ALLOW")), { authEnv: KEY_VAR });
		const response = await post(server, sampleRequest(), { authorization: "Bearer k-wrong-0000" });
		expect(await response.text()).not.toContain(KEY);
	});

	it("needs no key when it has no authEnv", async () => {
		const server = await serve(stubModel(verdictReply("ALLOW")));
		const response = await post(server, sampleRequest());
		expect(response.status).toBe(200);
	});
});

describe("a body that is not a decider request", () => {
	const { action, ...noAction } = sampleRequest();
	const { last_response: _lastResponse, ...noLastResponse } = sampleRequest();
	void action;
	const bad: [string, unknown][] = [
		["text that is not JSON", "not json"],
		["an empty object", {}],
		["an action with no fields", { ...sampleRequest(), action: {} }],
		["a body with no action", noAction],
		["a body with no last_response", noLastResponse],
	];

	it.each(bad)("answers 400 for %s, and makes no model call", async (_name, body) => {
		const model = stubModel(verdictReply("ALLOW"));
		const server = await serve(model);
		const response = await post(server, body);
		expect(response.status).toBe(400);
		expect(model.calls).toEqual([]);
	});

	it.each(bad)("answers 400 for %s with the right key, and makes no model call", async (_name, body) => {
		process.env[KEY_VAR] = KEY;
		const model = stubModel(verdictReply("ALLOW"));
		const server = await serve(model, { authEnv: KEY_VAR });
		const response = await post(server, body, { authorization: `Bearer ${KEY}` });
		expect(response.status).toBe(400);
		expect(model.calls).toEqual([]);
	});
});

describe("decide", () => {
	it.each(["ALLOW", "ASK", "DENY"] as const)("gives { verdict: %s } for a model reply with that verdict", async (verdict) => {
		const decide = await loadDecide();
		expect(await decide(sampleRequest(), stubModel(verdictReply(verdict)))).toEqual({ verdict });
	});

	it("gives ASK for a reply that is not JSON, and for an unknown verdict", async () => {
		const decide = await loadDecide();
		expect(await decide(sampleRequest(), stubModel("sounds fine to me"))).toEqual({ verdict: "ASK" });
		expect(await decide(sampleRequest(), stubModel(verdictReply("PROCEED")))).toEqual({ verdict: "ASK" });
	});

	it("gives ASK, and does not throw, when the model throws", async () => {
		const decide = await loadDecide();
		expect(await decide(sampleRequest(), stubModel(new Error("boom")))).toEqual({ verdict: "ASK" });
	});

	it("sends one prompt that holds the action text and the Reading summary", async () => {
		const decide = await loadDecide();
		const model = stubModel(verdictReply("ALLOW"));
		await decide(sampleRequest(), model);
		expect(model.calls).toHaveLength(1);
		expect(model.calls[0]?.prompt).toContain(ACTION_TEXT);
		expect(model.calls[0]?.prompt).toContain(SUMMARY_TEXT);
	});
});

// The decider call of slice 4 (hosts/durable/decider_call) against the running server.
describe("the contract with askDecider of slice 4", () => {
	const deps = (env: Record<string, string | undefined> = {}) => ({ fetch: globalThis.fetch, env, now: Date.now });
	const ruleFor = (server: RunningDecider, extra: { auth_env?: string } = {}) => ({ url: pathUrl(server, "/decide"), timeout_ms: 5000, allow_at: 0.9, deny_at: 0.2, ...extra });

	it.each(["ALLOW", "DENY", "ASK"] as const)("gives %s end to end for a model reply with that verdict", async (verdict: Verdict) => {
		const ask = await loadAskDecider();
		const server = await serve(stubModel(verdictReply(verdict)));
		const outcome = await ask(ruleFor(server), sampleRequest(), deps());
		expect(outcome.answer).toBe(verdict);
	});

	it("gives ASK end to end for a model reply that is not JSON", async () => {
		const ask = await loadAskDecider();
		const server = await serve(stubModel("Looks fine, go ahead."));
		const outcome = await ask(ruleFor(server), sampleRequest(), deps());
		expect(outcome.answer).toBe("ASK");
	});

	it("gives ASK end to end when the model throws", async () => {
		const ask = await loadAskDecider();
		const server = await serve(stubModel(new Error("boom")));
		const outcome = await ask(ruleFor(server), sampleRequest(), deps());
		expect(outcome.answer).toBe("ASK");
	});

	it("gives ALLOW with the right key in the auth_env variable of the rule", async () => {
		const ask = await loadAskDecider();
		process.env[KEY_VAR] = KEY;
		const server = await serve(stubModel(verdictReply("ALLOW")), { authEnv: KEY_VAR });
		const outcome = await ask(ruleFor(server, { auth_env: "DECIDER_KEY" }), sampleRequest(), deps({ DECIDER_KEY: KEY }));
		expect(outcome.answer).toBe("ALLOW");
	});

	it("gives ASK for the 401 of a wrong key, and the model is not called", async () => {
		const ask = await loadAskDecider();
		process.env[KEY_VAR] = KEY;
		const model = stubModel(verdictReply("ALLOW"));
		const server = await serve(model, { authEnv: KEY_VAR });
		const outcome = await ask(ruleFor(server, { auth_env: "DECIDER_KEY" }), sampleRequest(), deps({ DECIDER_KEY: "k-wrong-0000" }));
		expect(outcome.answer).toBe("ASK");
		expect(model.calls).toEqual([]);
	});

	it("gives ASK for the 401 of a rule with no auth_env, and the model is not called", async () => {
		const ask = await loadAskDecider();
		process.env[KEY_VAR] = KEY;
		const model = stubModel(verdictReply("ALLOW"));
		const server = await serve(model, { authEnv: KEY_VAR });
		const outcome = await ask(ruleFor(server), sampleRequest(), deps());
		expect(outcome.answer).toBe("ASK");
		expect(model.calls).toEqual([]);
	});
});
