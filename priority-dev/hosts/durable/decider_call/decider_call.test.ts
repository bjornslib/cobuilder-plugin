import { afterEach, describe, expect, it } from "vitest";
import { type DeciderDeps, deciderRule, loadAskDecider, sampleRequest } from "../test_support/decider_modules.ts";
import { type DeciderStep, type FakeDecider, fakeDecider, refusedUrl } from "../test_support/fake_decider.ts";

// policy-deciders slice 4, askDecider: one POST with a timeout to a real node:http fake. It never throws, and it never gives ALLOW for a failure.
// The outcome is { url, answer, detail, latencyMs }. Its `url` has no query string and no credentials, and no key appears in it.

const KEY = "k-live-7c1e90ab";
const open: FakeDecider[] = [];

afterEach(async () => {
	for (const fake of open.splice(0)) await fake.close();
});

async function fakeOf(...script: DeciderStep[]): Promise<FakeDecider> {
	const fake = await fakeDecider(script);
	open.push(fake);
	return fake;
}

const depsOf = (env: DeciderDeps["env"] = {}): DeciderDeps => ({ fetch: globalThis.fetch, env, now: Date.now });

describe("the request", () => {
	it("is one POST with the JSON of the request as its body", async () => {
		const ask = await loadAskDecider();
		const fake = await fakeOf({ body: { verdict: "ALLOW" } });
		await ask(deciderRule(fake.url), sampleRequest(), depsOf());
		expect(fake.requests).toHaveLength(1);
		expect(fake.requests[0]).toMatchObject({ method: "POST", path: "/decide", json: sampleRequest() });
		expect(String(fake.requests[0]?.headers["content-type"])).toContain("application/json");
	});

	it("sends no Authorization header when the rule has no auth_env", async () => {
		const ask = await loadAskDecider();
		const fake = await fakeOf({ body: { verdict: "ALLOW" } });
		await ask(deciderRule(fake.url), sampleRequest(), depsOf({ DECIDER_KEY: KEY }));
		expect(fake.requests[0]?.headers.authorization).toBeUndefined();
	});

	it("sends the value of the auth_env variable as a Bearer header", async () => {
		const ask = await loadAskDecider();
		const fake = await fakeOf({ body: { verdict: "ALLOW" } });
		await ask(deciderRule(fake.url, { auth_env: "DECIDER_KEY" }), sampleRequest(), depsOf({ DECIDER_KEY: KEY }));
		expect(fake.requests[0]?.headers.authorization).toBe(`Bearer ${KEY}`);
	});

	it("makes no call at all when the auth_env variable is unset, and gives ASK", async () => {
		const ask = await loadAskDecider();
		const fake = await fakeOf({ body: { verdict: "ALLOW" } });
		const outcome = await ask(deciderRule(fake.url, { auth_env: "DECIDER_KEY" }), sampleRequest(), depsOf({}));
		expect(fake.requests).toEqual([]);
		expect(outcome.answer).toBe("ASK");
		expect(typeof outcome.detail).toBe("string");
		expect(outcome.detail).not.toBe("");
	});
});

describe("the answer", () => {
	it.each(["ALLOW", "ASK", "DENY"] as const)("gives %s for the verdict of the same name, with the url of the rule and a latency", async (verdict) => {
		const ask = await loadAskDecider();
		const fake = await fakeOf({ body: { verdict } });
		const outcome = await ask(deciderRule(fake.url), sampleRequest(), depsOf());
		expect(outcome).toMatchObject({ url: fake.url, answer: verdict });
		expect(typeof outcome.detail).toBe("string");
		expect(outcome.latencyMs).toBeGreaterThanOrEqual(0);
	});

	it.each([
		[0.94, "ALLOW"],
		[0.9, "ALLOW"],
		[0.5, "ASK"],
		[0.19, "DENY"],
	] as const)("reads allow_probability %s against allow_at 0.9 and deny_at 0.2 as %s", async (allow_probability, expected) => {
		const ask = await loadAskDecider();
		const fake = await fakeOf({ body: { allow_probability } });
		expect((await ask(deciderRule(fake.url), sampleRequest(), depsOf())).answer).toBe(expected);
	});

	it("measures the latency of a slow answer from the clock of the call", async () => {
		const ask = await loadAskDecider();
		const fake = await fakeOf({ body: { verdict: "ALLOW" }, delayMs: 150 });
		const outcome = await ask(deciderRule(fake.url, { timeout_ms: 5000 }), sampleRequest(), depsOf());
		expect(outcome.answer).toBe("ALLOW");
		expect(outcome.latencyMs).toBeGreaterThanOrEqual(100);
		expect(outcome.latencyMs).toBeLessThan(3000);
	});
});

describe("a failure gives ASK, and never throws", () => {
	it("gives ASK for a decider that answers after timeout_ms, near the timeout", async () => {
		const ask = await loadAskDecider();
		const fake = await fakeOf({ body: { verdict: "ALLOW" }, delayMs: 1500 });
		const outcome = await ask(deciderRule(fake.url, { timeout_ms: 100 }), sampleRequest(), depsOf());
		expect(outcome.answer).toBe("ASK");
		expect(outcome.detail).toMatch(/timeout/i);
		expect(outcome.latencyMs).toBeLessThan(1000);
	});

	it("gives ASK for a refused connection", async () => {
		const ask = await loadAskDecider();
		const url = await refusedUrl();
		const outcome = await ask(deciderRule(url), sampleRequest(), depsOf());
		expect(outcome).toMatchObject({ url, answer: "ASK" });
		expect(outcome.detail).not.toBe("");
	});

	it("gives ASK for a status that is not 2xx, even when the body says ALLOW", async () => {
		const ask = await loadAskDecider();
		const fake = await fakeOf({ status: 500, body: { verdict: "ALLOW" } });
		const outcome = await ask(deciderRule(fake.url), sampleRequest(), depsOf());
		expect(outcome.answer).toBe("ASK");
		expect(outcome.detail).toContain("500");
	});

	it("gives ASK for a body that is not JSON", async () => {
		const ask = await loadAskDecider();
		const fake = await fakeOf({ raw: "ALLOW, go ahead" });
		expect((await ask(deciderRule(fake.url), sampleRequest(), depsOf())).answer).toBe("ASK");
	});

	it("gives ASK for an unknown verdict", async () => {
		const ask = await loadAskDecider();
		const fake = await fakeOf({ body: { verdict: "MAYBE" } });
		expect((await ask(deciderRule(fake.url), sampleRequest(), depsOf())).answer).toBe("ASK");
	});

	it("gives ASK for a fetch that throws, and does not throw itself", async () => {
		const ask = await loadAskDecider();
		const throwing: DeciderDeps = { ...depsOf(), fetch: () => Promise.reject(new TypeError("fetch failed")) };
		const outcome = await ask(deciderRule("http://127.0.0.1:9/decide"), sampleRequest(), throwing);
		expect(outcome.answer).toBe("ASK");
	});
});

describe("the outcome keeps no key and no credentials", () => {
	it("has the url of the rule with no query string, and the call still carries the query", async () => {
		const ask = await loadAskDecider();
		const fake = await fakeOf({ body: { verdict: "ALLOW" } });
		const outcome = await ask(deciderRule(`${fake.url}?token=q-secret-77`), sampleRequest(), depsOf());
		expect(outcome.url).toBe(fake.url);
		expect(JSON.stringify(outcome)).not.toContain("q-secret-77");
		expect(fake.requests[0]?.path).toBe("/decide?token=q-secret-77");
	});

	it("has no user and no password of the url", async () => {
		const ask = await loadAskDecider();
		const fake = await fakeOf({ body: { verdict: "ALLOW" } });
		const outcome = await ask(deciderRule(fake.url.replace("http://", "http://alice:pw-secret-91@")), sampleRequest(), depsOf());
		expect(outcome.url).toBe(fake.url);
		expect(JSON.stringify(outcome)).not.toContain("pw-secret-91");
	});

	it.each([
		["ALLOW", { body: { verdict: "ALLOW" } }],
		["a 500", { status: 500, body: { error: "no" } }],
		["a body that is not JSON", { raw: "nope" }],
	] as const)("holds no key value for %s", async (_name, step) => {
		const ask = await loadAskDecider();
		const fake = await fakeOf(step);
		const outcome = await ask(deciderRule(fake.url, { auth_env: "DECIDER_KEY" }), sampleRequest(), depsOf({ DECIDER_KEY: KEY }));
		expect(JSON.stringify(outcome)).not.toContain(KEY);
	});

	it("holds no key value for a refused connection", async () => {
		const ask = await loadAskDecider();
		const outcome = await ask(deciderRule(await refusedUrl(), { auth_env: "DECIDER_KEY" }), sampleRequest(), depsOf({ DECIDER_KEY: KEY }));
		expect(outcome.answer).toBe("ASK");
		expect(JSON.stringify(outcome)).not.toContain(KEY);
	});
});
