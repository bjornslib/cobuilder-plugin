import { afterEach, describe, expect, it } from "vitest";
import { type DeciderDeps, DECIDE_RULE_ID, type DecidedGateDecision, deciderRule, type DeciderRequest, loadDeciderGate, loadResolveDecider } from "../test_support/decider_modules.ts";
import { type DeciderStep, type FakeDecider, fakeDecider } from "../test_support/fake_decider.ts";
import { CHILD_ID, NEWEST_HASH, REPLY_TEXT, stateOf, steerableReading } from "../test_support/steer_gate_modules.ts";

// policy-deciders slice 4, resolveDecider(decision, call, newest, deps): the steer gate gave ASK with a `decider` field, and this asks the decider.
// It gives the decision back with `verdict` from the answer and `decidedBy` set to the outcome, and it keeps the rule id, the action hash, and the
// reading hash. A decision with no decider comes back as it is, and nothing is called. The body of the POST is the DeciderRequest of contracts.md.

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
const call = { childId: CHILD_ID, text: REPLY_TEXT, followsD1: false, readingHash: NEWEST_HASH };

/** The newest Reading of a team lead, with the fields that the request shows. */
function newestReading(summary: string | undefined = undefined, lastResponse = "The reader is done.") {
	const base = steerableReading();
	return { ...base, lastResponse, reading: { ...base.reading, stop_kind: "turn_end" as const, ...(summary === undefined ? {} : { agentSummary: summary }) } };
}

/** The decision that the gate gives for a reply under a DECIDE rule: ASK, the rule id, and the decider. */
async function askedDecision(url: string, overrides = {}): Promise<DecidedGateDecision> {
	const gate = await loadDeciderGate(deciderRule(url, overrides));
	const decision = gate(call, stateOf([newestReading()])) as DecidedGateDecision;
	expect(decision, "the gate gives ASK with the decider").toMatchObject({ verdict: "ASK", ruleId: DECIDE_RULE_ID });
	return decision;
}

describe("the decision that comes back", () => {
	it.each([
		["ALLOW", { verdict: "ALLOW" }],
		["DENY", { verdict: "DENY" }],
		["ASK", { verdict: "ASK" }],
		["ALLOW", { allow_probability: 0.97 }],
		["DENY", { allow_probability: 0.03 }],
	] as const)("takes the verdict %s from the answer %j, keeps the ids, and sets decidedBy", async (expected, body) => {
		const resolveDecider = await loadResolveDecider();
		const fake = await fakeOf({ body });
		const decision = await askedDecision(fake.url);
		const resolved = await resolveDecider(decision, call, newestReading(), depsOf());
		expect(resolved).toMatchObject({
			verdict: expected,
			ruleId: DECIDE_RULE_ID,
			actionHash: decision.actionHash,
			readingHash: NEWEST_HASH,
			decidedBy: { url: fake.url, answer: expected },
		});
		expect(resolved.decidedBy?.latencyMs).toBeGreaterThanOrEqual(0);
	});

	it("gives ASK with decidedBy for a failure, and never ALLOW", async () => {
		const resolveDecider = await loadResolveDecider();
		const fake = await fakeOf({ status: 500, body: { verdict: "ALLOW" } });
		const resolved = await resolveDecider(await askedDecision(fake.url), call, newestReading(), depsOf());
		expect(resolved).toMatchObject({ verdict: "ASK", decidedBy: { url: fake.url, answer: "ASK" } });
	});

	it("gives ASK and makes no call when the auth_env variable is unset", async () => {
		const resolveDecider = await loadResolveDecider();
		const fake = await fakeOf({ body: { verdict: "ALLOW" } });
		const resolved = await resolveDecider(await askedDecision(fake.url, { auth_env: "DECIDER_KEY" }), call, newestReading(), depsOf({}));
		expect(fake.requests).toEqual([]);
		expect(resolved).toMatchObject({ verdict: "ASK", decidedBy: { answer: "ASK" } });
	});

	it("sends the key as a Bearer header and puts it nowhere in the decision", async () => {
		const resolveDecider = await loadResolveDecider();
		const fake = await fakeOf({ body: { verdict: "ALLOW" } });
		const resolved = await resolveDecider(await askedDecision(fake.url, { auth_env: "DECIDER_KEY" }), call, newestReading(), depsOf({ DECIDER_KEY: KEY }));
		expect(fake.requests[0]?.headers.authorization).toBe(`Bearer ${KEY}`);
		expect(JSON.stringify(resolved)).not.toContain(KEY);
	});

	it("gives a decision with no decider back as it is, with no call", async () => {
		const resolveDecider = await loadResolveDecider();
		const fake = await fakeOf({ body: { verdict: "ALLOW" } });
		const plain = { verdict: "ASK", ruleId: "orchestrator-reply", actionHash: "a-1", readingHash: NEWEST_HASH } as const;
		expect(await resolveDecider({ ...plain }, call, newestReading(), depsOf())).toEqual(plain);
		expect(fake.requests).toEqual([]);
	});
});

describe("the body of the request", () => {
	async function bodyOf(newest: ReturnType<typeof newestReading> | undefined, extra: Partial<typeof call> = {}): Promise<DeciderRequest> {
		const resolveDecider = await loadResolveDecider();
		const fake = await fakeOf({ body: { verdict: "ASK" } });
		await resolveDecider(await askedDecision(fake.url), { ...call, ...extra }, newest, depsOf());
		expect(fake.requests).toHaveLength(1);
		return fake.requests[0]?.json as DeciderRequest;
	}

	it("has version 1, the rule id, and the action of the steer", async () => {
		const body = await bodyOf(newestReading("The agent finished the reader."));
		expect(body).toMatchObject({ version: 1, rule_id: DECIDE_RULE_ID, action: { kind: "reply", child_id: CHILD_ID, text: REPLY_TEXT } });
	});

	it("shows the Reading: stop kind, status, priority, flags, and the agent summary", async () => {
		const body = await bodyOf(newestReading("The agent finished the reader."));
		expect(body.reading).toEqual({
			stop_kind: "turn_end",
			status: "done",
			priority: "P2",
			needs_human: false,
			abstain: false,
			score_holds: true,
			summary: "The agent finished the reader.",
		});
	});

	it("gives an empty summary when the Reading has no agent summary", async () => {
		expect((await bodyOf(newestReading())).reading.summary).toBe("");
	});

	it("cuts the summary to 500 characters", async () => {
		const body = await bodyOf(newestReading("s".repeat(900)));
		expect(body.reading.summary).toBe("s".repeat(500));
	});

	it("holds the last response when it has 2000 characters or fewer", async () => {
		expect((await bodyOf(newestReading("x", "The reader is done."))).last_response).toBe("The reader is done.");
	});

	it("holds the last 2000 characters of a longer last response, counted from its end", async () => {
		const long = `${"a".repeat(500)}${"b".repeat(2000)}`;
		const body = await bodyOf(newestReading("x", long));
		expect(body.last_response).toBe("b".repeat(2000));
	});
});
