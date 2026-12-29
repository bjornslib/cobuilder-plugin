import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { authorizationRecordsOf } from "../test_support/authorization_records.ts";
import { DECIDE_RULE_ID, type DecidedGateDecision, type DeciderOutcome, type DeciderRule, deciderRule, loadDeciderGate } from "../test_support/decider_modules.ts";
import { type DeciderStep, type FakeDecider, fakeDecider, refusedUrl } from "../test_support/fake_decider.ts";
import { exportOf, loadStartHost } from "../test_support/host_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL, scriptedModel } from "../test_support/scripted_model.ts";
import {
	CHILD_ID,
	loadSteerTeamLead,
	type OrchestratorState,
	REPLY_TEXT,
	sessionTextAt,
	stateOf,
	steerableReading,
	type SteerCall,
	type SteerDeps,
	TEAM_LEAD_FILE,
	transcriptRefOf,
} from "../test_support/steer_gate_modules.ts";
import { steerTextOf } from "../test_support/steer_message.ts";
import { context } from "../test_support/transcript_reader.ts";

// policy-deciders slice 4, the steer tool asks the decider. `steerTeamLead(call, deps)` gets `deps.decider`, { fetch, env }. When the gate gives ASK with a
// `decider` field, the tool calls resolveDecider before it decides what to do:
//   ALLOW -> the authorization record (ruleId of the DECIDE rule, decidedBy), the newest-Reading check, the send. DENY and ASK -> onBlocked with the
//   resolved decision, and nothing is sent or written. A failure of any kind gives ASK. The key of auth_env never reaches a record, an item, or a decision.
// The scene is real: a Durable store, the policy of a DECIDE rule, and a node:http fake decider. The route and the process port are fakes.

const KEY = "k-live-7c1e90ab";
const STATE = stateOf([steerableReading()]);
const CALL: SteerCall = { childId: CHILD_ID, text: REPLY_TEXT };

let dir: string;
let storeFile: string;
const open: Harness[] = [];
const fakes: FakeDecider[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "steer-decider-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const harness of open.splice(0)) await harness.close(context);
	for (const fake of fakes.splice(0)) await fake.close();
	await rm(dir, { recursive: true, force: true });
});

async function fakeOf(...script: DeciderStep[]): Promise<FakeDecider> {
	const fake = await fakeDecider(script);
	fakes.push(fake);
	return fake;
}

type AttentionItem = { verdict: string; ruleId: string; reason?: string; text?: string };
type OpenAttention = (d: DecidedGateDecision, childId: string, deps: { harness: Harness; state(): OrchestratorState; steer: { text: string; now(): number } }) => Promise<AttentionItem | null>;
type FindAttention = (harness: Harness, actionHash: string) => Promise<AttentionItem | undefined>;

type Scene = {
	call(overrides?: Partial<SteerCall>): Promise<string>;
	sent: { childId: string; text: string }[];
	blocked: DecidedGateDecision[];
	harness: Harness;
	/** The attention item that the blocked decision opened, or undefined. */
	itemOf(decision: DecidedGateDecision | undefined): Promise<AttentionItem | undefined>;
};

/** One scene: a store, the gate of a DECIDE rule `rule`, and the decider deps `env` and `fetchWith`. `state` can change while the decider answers. */
async function sceneOf(rule: DeciderRule, o: { env?: Record<string, string | undefined>; state?: () => OrchestratorState; fetchWith?: (real: typeof fetch) => typeof fetch; gate?: SteerDeps["gate"] } = {}): Promise<Scene> {
	const steerTeamLead = await loadSteerTeamLead();
	const startHost = await loadStartHost();
	const openAttention = await exportOf<OpenAttention>("../attention_notification/attention_item.ts", "openAttention");
	const findAttention = await exportOf<FindAttention>("../attention_notification/attention_item.ts", "findAttention");
	const { harness } = await startHost({ storeFile, model: SCRIPTED_MODEL, models: scriptedModel().models });
	open.push(harness);
	const gate = o.gate ?? (await loadDeciderGate(rule));
	const sent: Scene["sent"] = [];
	const blocked: DecidedGateDecision[] = [];
	const state = o.state ?? (() => STATE);
	const deps = (text: string): SteerDeps & { decider: { fetch: typeof fetch; env: Record<string, string | undefined> } } => ({
		state,
		gate,
		route: {
			async steer(childId, steerText) {
				sent.push({ childId, text: steerTextOf(steerText) });
				return "queued";
			},
		},
		harness,
		ports: fakeProcessPort({ [TEAM_LEAD_FILE]: sessionTextAt() }).port,
		now: Date.now,
		steerId: "call-1",
		transcriptRef: transcriptRefOf,
		decider: { fetch: o.fetchWith === undefined ? globalThis.fetch : o.fetchWith(globalThis.fetch), env: o.env ?? {} },
		onBlocked: async (decision, childId) => {
			blocked.push(decision as DecidedGateDecision);
			await openAttention(decision as DecidedGateDecision, childId, { harness, state, steer: { text, now: Date.now } });
		},
	});
	return {
		call: (overrides = {}) => steerTeamLead({ ...CALL, ...overrides }, deps(overrides.text ?? CALL.text)),
		sent,
		blocked,
		harness,
		itemOf: async (decision) => (decision === undefined ? undefined : findAttention(harness, decision.actionHash)),
	};
}

const recordsText = () => JSON.stringify(authorizationRecordsOf(storeFile));

describe("the decider answers ALLOW", () => {
	it("sends the steer once, under the DECIDE rule, and names the decider in the authorization record", async () => {
		const fake = await fakeOf({ body: { verdict: "ALLOW" } });
		const scene = await sceneOf(deciderRule(fake.url));
		expect(await scene.call()).toBe("sent");
		expect(scene.sent).toEqual([{ childId: CHILD_ID, text: REPLY_TEXT }]);
		expect(fake.requests).toHaveLength(1);
		const records = authorizationRecordsOf(storeFile) as (ReturnType<typeof authorizationRecordsOf>[number] & { decidedBy?: DeciderOutcome })[];
		expect(records).toHaveLength(1);
		expect(records[0]).toMatchObject({ childId: CHILD_ID, ruleId: DECIDE_RULE_ID, followsD1: false, decidedBy: { url: fake.url, answer: "ALLOW" } });
		expect(records[0]?.decidedBy?.latencyMs).toBeGreaterThanOrEqual(0);
		expect(typeof records[0]?.sentAt).toBe("number");
		expect(scene.blocked).toEqual([]);
	});

	it("records the latency of a slow decider", async () => {
		const fake = await fakeOf({ body: { verdict: "ALLOW" }, delayMs: 150 });
		const scene = await sceneOf(deciderRule(fake.url, { timeout_ms: 5000 }));
		expect(await scene.call()).toBe("sent");
		const record = authorizationRecordsOf(storeFile)[0] as { decidedBy?: DeciderOutcome } | undefined;
		expect(record?.decidedBy?.latencyMs).toBeGreaterThanOrEqual(100);
	});

	it("sends a rerun of one call as duplicate, with no second send", async () => {
		const fake = await fakeOf({ body: { verdict: "ALLOW" } });
		const scene = await sceneOf(deciderRule(fake.url));
		expect(await scene.call()).toBe("sent");
		expect(await scene.call()).toBe("duplicate");
		expect(scene.sent).toHaveLength(1);
		expect(authorizationRecordsOf(storeFile)).toHaveLength(1);
	});

	it("sends the steer when a newer Reading arrives while the decider answers", async () => {
		const fake = await fakeOf({ body: { verdict: "ALLOW" } });
		let current = STATE;
		const newer = stateOf([steerableReading({}, { readingHash: "hash-newer", leafId: "m5" })]);
		const scene = await sceneOf(deciderRule(fake.url), {
			state: () => current,
			fetchWith: (real) => async (input, init) => {
				const response = await real(input, init);
				current = newer;
				return response;
			},
		});
		expect(await scene.call()).toBe("sent");
		expect(fake.requests).toHaveLength(1);
		expect(scene.sent).toHaveLength(1);
	});
});

describe("the decider answers DENY", () => {
	it("sends nothing and writes no record, and opens one item with the verdict DENY that names the decider, its answer, and its latency", async () => {
		const fake = await fakeOf({ body: { verdict: "DENY" } });
		const scene = await sceneOf(deciderRule(fake.url));
		expect(await scene.call()).toBe("blocked");
		expect(scene.sent).toEqual([]);
		expect(authorizationRecordsOf(storeFile)).toEqual([]);
		expect(scene.blocked).toHaveLength(1);
		const decision = scene.blocked[0];
		expect(decision).toMatchObject({ verdict: "DENY", ruleId: DECIDE_RULE_ID, decidedBy: { url: fake.url, answer: "DENY" } });
		const item = await scene.itemOf(decision);
		expect(item).toMatchObject({ verdict: "DENY", ruleId: DECIDE_RULE_ID });
		expect(item?.reason).toContain(fake.url);
		expect(item?.reason).toContain("DENY");
		expect(item?.reason).toContain(`${decision?.decidedBy?.latencyMs} ms`);
	});
});

describe("the probability form", () => {
	it.each([
		[0.95, "sent", "ALLOW"],
		[0.05, "blocked", "DENY"],
		[0.5, "blocked", "ASK"],
	] as const)("allow_probability %s with allow_at 0.9 and deny_at 0.2 gives %s", async (allow_probability, outcome, verdict) => {
		const fake = await fakeOf({ body: { allow_probability } });
		const scene = await sceneOf(deciderRule(fake.url));
		expect(await scene.call()).toBe(outcome);
		if (outcome === "sent") {
			expect(scene.sent).toHaveLength(1);
			return;
		}
		expect(scene.sent).toEqual([]);
		expect(scene.blocked[0]).toMatchObject({ verdict, decidedBy: { answer: verdict } });
		expect(await scene.itemOf(scene.blocked[0])).toMatchObject({ verdict });
	});

	it("a decider that answers ASK opens an item with the verdict ASK, and sends nothing", async () => {
		const fake = await fakeOf({ body: { verdict: "ASK" } });
		const scene = await sceneOf(deciderRule(fake.url));
		expect(await scene.call()).toBe("blocked");
		expect(scene.sent).toEqual([]);
		expect(fake.requests).toHaveLength(1);
		expect(scene.blocked[0]).toMatchObject({ verdict: "ASK", decidedBy: { url: fake.url, answer: "ASK" } });
		expect(await scene.itemOf(scene.blocked[0])).toMatchObject({ verdict: "ASK", ruleId: DECIDE_RULE_ID });
	});
});

describe("each failure gives ASK, an item, and no send", () => {
	const failures: [string, () => Promise<{ rule: DeciderRule; fake?: FakeDecider }>][] = [
		["a timeout", async () => {
			const fake = await fakeOf({ body: { verdict: "ALLOW" }, delayMs: 1500 });
			return { rule: deciderRule(fake.url, { timeout_ms: 100 }), fake };
		}],
		["a refused connection", async () => ({ rule: deciderRule(await refusedUrl()) })],
		["a 500 whose body says ALLOW", async () => {
			const fake = await fakeOf({ status: 500, body: { verdict: "ALLOW" } });
			return { rule: deciderRule(fake.url), fake };
		}],
		["a body that is not JSON", async () => {
			const fake = await fakeOf({ raw: "ALLOW" });
			return { rule: deciderRule(fake.url), fake };
		}],
		["the verdict MAYBE", async () => {
			const fake = await fakeOf({ body: { verdict: "MAYBE" } });
			return { rule: deciderRule(fake.url), fake };
		}],
	];

	it.each(failures)("%s", async (_name, make) => {
		const { rule } = await make();
		const scene = await sceneOf(rule);
		expect(await scene.call()).toBe("blocked");
		expect(scene.sent).toEqual([]);
		expect(authorizationRecordsOf(storeFile)).toEqual([]);
		expect(scene.blocked).toHaveLength(1);
		expect(scene.blocked[0]).toMatchObject({ verdict: "ASK", ruleId: DECIDE_RULE_ID, decidedBy: { url: rule.url, answer: "ASK" } });
		const item = await scene.itemOf(scene.blocked[0]);
		expect(item).toMatchObject({ verdict: "ASK", ruleId: DECIDE_RULE_ID });
		expect(item?.reason).toContain(rule.url);
		expect(item?.reason).toContain("ASK");
	});

	it("an auth_env variable that is unset makes no request at all", async () => {
		const fake = await fakeOf({ body: { verdict: "ALLOW" } });
		const scene = await sceneOf(deciderRule(fake.url, { auth_env: "DECIDER_KEY" }), { env: {} });
		expect(await scene.call()).toBe("blocked");
		expect(fake.requests).toEqual([]);
		expect(scene.sent).toEqual([]);
		expect(scene.blocked[0]).toMatchObject({ verdict: "ASK", decidedBy: { answer: "ASK" } });
		expect(await scene.itemOf(scene.blocked[0])).toMatchObject({ verdict: "ASK" });
	});
});

describe("the key of auth_env", () => {
	it("reaches the fake as a Bearer header, and appears in no record", async () => {
		const fake = await fakeOf({ body: { verdict: "ALLOW" } });
		const scene = await sceneOf(deciderRule(fake.url, { auth_env: "DECIDER_KEY" }), { env: { DECIDER_KEY: KEY } });
		expect(await scene.call()).toBe("sent");
		expect(fake.requests[0]?.headers.authorization).toBe(`Bearer ${KEY}`);
		expect(recordsText()).not.toContain(KEY);
		expect(recordsText()).toContain(fake.url);
	});

	it.each([
		["a DENY", { body: { verdict: "DENY" } }],
		["a 500", { status: 500, body: { verdict: "ALLOW" } }],
	] as const)("appears in no decision and no item after %s", async (_name, step) => {
		const fake = await fakeOf(step);
		const scene = await sceneOf(deciderRule(fake.url, { auth_env: "DECIDER_KEY" }), { env: { DECIDER_KEY: KEY } });
		expect(await scene.call()).toBe("blocked");
		expect(fake.requests[0]?.headers.authorization).toBe(`Bearer ${KEY}`);
		expect(JSON.stringify(scene.blocked)).not.toContain(KEY);
		expect(JSON.stringify(await scene.itemOf(scene.blocked[0]))).not.toContain(KEY);
	});

	it("is not in the url that the record names, when the url of the rule has a query string", async () => {
		const fake = await fakeOf({ body: { verdict: "ALLOW" } });
		const scene = await sceneOf(deciderRule(`${fake.url}?token=q-secret-77`));
		expect(await scene.call()).toBe("sent");
		expect(recordsText()).not.toContain("q-secret-77");
		expect((authorizationRecordsOf(storeFile)[0] as { decidedBy?: DeciderOutcome }).decidedBy?.url).toBe(fake.url);
	});
});

describe("no call for a steer that no DECIDE rule decides", () => {
	it("a DENY of the gate never calls the decider: a team lead that the host does not know", async () => {
		const fake = await fakeOf({ body: { verdict: "ALLOW" } });
		const scene = await sceneOf(deciderRule(fake.url));
		expect(await scene.call({ childId: "team-lead-99" })).toBe("blocked");
		expect(fake.requests).toEqual([]);
		expect(scene.sent).toEqual([]);
	});

	it("the press of the engineer never calls the decider: a gate that allows as engineer-press sends, and the fake sees no request", async () => {
		const fake = await fakeOf({ body: { verdict: "DENY" } });
		const press: SteerDeps["gate"] = () => ({ verdict: "ALLOW", ruleId: "engineer-press", actionHash: "press-1", readingHash: "hash-newest" });
		const scene = await sceneOf(deciderRule(fake.url), { gate: press });
		expect(await scene.call()).toBe("sent");
		expect(fake.requests).toEqual([]);
		expect(authorizationRecordsOf(storeFile)).toEqual([expect.objectContaining({ ruleId: "engineer-press" })]);
		expect("decidedBy" in (authorizationRecordsOf(storeFile)[0] ?? {})).toBe(false);
	});
});
