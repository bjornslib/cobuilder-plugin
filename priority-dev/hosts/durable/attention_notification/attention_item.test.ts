import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type AttentionDeps, type AttentionItem, loadCloseAttention, loadOpenAttention } from "../test_support/attention_modules.ts";
import { authorizationRecordsOf } from "../test_support/authorization_records.ts";
import { loadStartHost, loadWaitingWorkReport } from "../test_support/host_modules.ts";
import { SCRIPTED_MODEL, scriptedModel, type ScriptedModel } from "../test_support/scripted_model.ts";
import {
	CHILD_ID,
	continueCall,
	type GateDecision,
	loadReplyAskGate,
	loadSteerGate,
	NEWEST_HASH,
	type OrchestratorState,
	type SteerCall,
	stateOf,
	steerableReading,
} from "../test_support/steer_gate_modules.ts";
import { context } from "../test_support/transcript_reader.ts";

// Slice 12, the attention item. `openAttention(decision, childId, deps)` opens one attention item for an ASK or a DENY of the steer gate:
// a session-scope Durable document of kind `priority.attention_item`, keyed by the action hash, whose value is the AttentionItem itself.
// It returns the item, or null when the action hash already has an item (it then writes nothing). `closeAttention(harness, actionHash)`
// retires the document. The waiting-work report of slice 3 lists every item that is not retired, so the tests read the store through it.
//
// The design (epic-E6-design.md) gives `openAttention(d, childId)` with two parameters. The level needs the Reading priority and the
// store needs the harness, and the decision holds neither, so this contract adds a third parameter, `deps = { harness, state }`.
// The level rule is `schemas.md` section 7 read for the Reading priority: P1 gives N0, P2 gives N1, P3 gives N2, and no priority or no Reading gives N2.

let dir: string;
let storeFile: string;
let model: ScriptedModel;
const open: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "attention-item-"));
	storeFile = join(dir, "store.sqlite");
	model = scriptedModel();
});

afterEach(async () => {
	for (const harness of open.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

async function openHost(): Promise<Harness> {
	const startHost = await loadStartHost();
	const { harness } = await startHost({ storeFile, model: SCRIPTED_MODEL, models: model.models });
	open.push(harness);
	return harness;
}

async function closeHost(harness: Harness): Promise<void> {
	open.splice(open.indexOf(harness), 1);
	await harness.close(context);
}

const depsOf = (harness: Harness, state: OrchestratorState): AttentionDeps => ({ harness, state: () => state });

/** The steer gate decision of a call. The test checks the verdict, so a change of the gate never turns a scene into a different test. */
async function decide(call: SteerCall, state: OrchestratorState, verdict: "ASK" | "DENY"): Promise<GateDecision> {
	// A reply of the orchestrator passes by orchestrator-reply since 2026-12-15 (ADR-0054): the ASK scenes use a policy where that rule says ASK.
	const decision = (await loadReplyAskGate())(call, state);
	expect(decision.verdict).toBe(verdict);
	return decision;
}

/** An ASK: a steer that is not a D1 step sent unchanged, on a Reading of the given priority. */
const askedState = (priority: string | null) => stateOf([steerableReading({ priority })]);
const askedCall = (overrides: Partial<SteerCall> = {}) => continueCall({ followsD1: false, ...overrides });

/** A DENY: the newest Reading says `needs_human`. */
const deniedState = (priority: string | null = "P1") => stateOf([steerableReading({ needs_human: true, priority })]);

const attentionOf = async () => (await loadWaitingWorkReport())(storeFile).attention;

describe("an ASK opens one attention item", () => {
	it("returns the item with the decision's verdict, rule, action hash, and Reading hash, and the level of the Reading priority", async () => {
		const openAttention = await loadOpenAttention();
		const harness = await openHost();
		const state = askedState("P2");
		const decision = await decide(askedCall(), state, "ASK");
		const item = await openAttention(decision, CHILD_ID, depsOf(harness, state));
		expect(item).toEqual({
			childId: CHILD_ID,
			level: "N1",
			verdict: "ASK",
			ruleId: decision.ruleId,
			actionHash: decision.actionHash,
			readingHash: NEWEST_HASH,
		});
	});

	it("writes the item as the document value, so the waiting-work report lists exactly that item", async () => {
		const openAttention = await loadOpenAttention();
		const harness = await openHost();
		const state = askedState("P2");
		const item = await openAttention(await decide(askedCall(), state, "ASK"), CHILD_ID, depsOf(harness, state));
		expect(item).not.toBeNull();
		expect(await attentionOf()).toEqual([item]);
	});

	it("writes no authorization record: an attention item is not a pending steer", async () => {
		const openAttention = await loadOpenAttention();
		const harness = await openHost();
		const state = askedState("P2");
		await openAttention(await decide(askedCall(), state, "ASK"), CHILD_ID, depsOf(harness, state));
		expect(authorizationRecordsOf(storeFile)).toEqual([]);
		expect((await loadWaitingWorkReport())(storeFile).pendingSteers).toEqual([]);
	});
});

describe("a DENY opens one attention item", () => {
	it("returns a DENY item with the rule id of the DENY rule", async () => {
		const openAttention = await loadOpenAttention();
		const harness = await openHost();
		const state = deniedState("P1");
		const decision = await decide(continueCall(), state, "DENY");
		const item = await openAttention(decision, CHILD_ID, depsOf(harness, state));
		expect(item).toEqual({
			childId: CHILD_ID,
			level: "N0",
			verdict: "DENY",
			ruleId: decision.ruleId,
			actionHash: decision.actionHash,
			readingHash: NEWEST_HASH,
		});
		expect(await attentionOf()).toEqual([item]);
	});

	it("opens an item for a steer to an unknown team lead: the Reading hash is empty and the level is N2", async () => {
		const openAttention = await loadOpenAttention();
		const harness = await openHost();
		const state = askedState("P1");
		const decision = await decide(continueCall({ childId: "team-lead-unknown" }), state, "DENY");
		const item = await openAttention(decision, "team-lead-unknown", depsOf(harness, state));
		expect(item).toMatchObject({ childId: "team-lead-unknown", verdict: "DENY", readingHash: "", level: "N2" });
		expect(await attentionOf()).toEqual([item]);
	});
});

describe("the level comes from the Reading priority", () => {
	it.each([
		["P1", "N0"],
		["P2", "N1"],
		["P3", "N2"],
		[null, "N2"],
	] as const)("gives %s the level %s", async (priority, level) => {
		const openAttention = await loadOpenAttention();
		const harness = await openHost();
		const state = askedState(priority);
		const item = await openAttention(await decide(askedCall(), state, "ASK"), CHILD_ID, depsOf(harness, state));
		expect(item?.level).toBe(level);
		expect(await attentionOf()).toEqual([expect.objectContaining({ level })]);
	});

	it("reads the priority of the newest Reading at the time of the call, not of an older one", async () => {
		const openAttention = await loadOpenAttention();
		const harness = await openHost();
		const state = askedState("P3");
		const decision = await decide(askedCall(), state, "ASK");
		const newer = askedState("P1");
		const item = await openAttention(decision, CHILD_ID, depsOf(harness, newer));
		expect(item?.level).toBe("N0");
	});

	it("gives the same level for an ASK and a DENY of the same priority", async () => {
		const openAttention = await loadOpenAttention();
		const harness = await openHost();
		const asked = await openAttention(await decide(askedCall(), askedState("P2"), "ASK"), CHILD_ID, depsOf(harness, askedState("P2")));
		const denied = await openAttention(await decide(continueCall(), deniedState("P2"), "DENY"), CHILD_ID, depsOf(harness, deniedState("P2")));
		expect([asked?.level, denied?.level]).toEqual(["N1", "N1"]);
	});
});

describe("one item for each action hash", () => {
	it("returns null for the same decision a second time, and the store still holds one item", async () => {
		const openAttention = await loadOpenAttention();
		const harness = await openHost();
		const state = askedState("P2");
		const decision = await decide(askedCall(), state, "ASK");
		const first = await openAttention(decision, CHILD_ID, depsOf(harness, state));
		expect(first).not.toBeNull();
		expect(await openAttention(decision, CHILD_ID, depsOf(harness, state))).toBeNull();
		expect(await attentionOf()).toEqual([first]);
	});

	it("returns null for a second decision of the same steer, though the Reading priority changed, and keeps the first level", async () => {
		const openAttention = await loadOpenAttention();
		const harness = await openHost();
		const decision = await decide(askedCall(), askedState("P3"), "ASK");
		await openAttention(decision, CHILD_ID, depsOf(harness, askedState("P3")));
		expect(await openAttention(decision, CHILD_ID, depsOf(harness, askedState("P1")))).toBeNull();
		expect(await attentionOf()).toEqual([expect.objectContaining({ level: "N2" })]);
	});

	it("opens a second item for a steer with another text, because its action hash differs", async () => {
		const openAttention = await loadOpenAttention();
		const harness = await openHost();
		const state = askedState("P2");
		const one = await decide(askedCall(), state, "ASK");
		const two = await decide(askedCall({ text: "Run the linter instead." }), state, "ASK");
		expect(two.actionHash).not.toBe(one.actionHash);
		expect(await openAttention(one, CHILD_ID, depsOf(harness, state))).not.toBeNull();
		expect(await openAttention(two, CHILD_ID, depsOf(harness, state))).not.toBeNull();
		const items = (await attentionOf()) as AttentionItem[];
		expect(items.map((item) => item.actionHash).sort()).toEqual([one.actionHash, two.actionHash].sort());
	});

	it("returns null after a host restart on the same store, and the store still holds one item", async () => {
		const openAttention = await loadOpenAttention();
		const first = await openHost();
		const state = askedState("P2");
		const decision = await decide(askedCall(), state, "ASK");
		const item = await openAttention(decision, CHILD_ID, depsOf(first, state));
		expect(item).not.toBeNull();
		await closeHost(first);
		model = scriptedModel();
		const second = await openHost();
		expect(await openAttention(decision, CHILD_ID, depsOf(second, state))).toBeNull();
		expect(await attentionOf()).toEqual([item]);
	});
});

describe("only an ASK or a DENY opens an item", () => {
	it("rejects an ALLOW decision and writes nothing", async () => {
		const openAttention = await loadOpenAttention();
		const harness = await openHost();
		const state = stateOf([steerableReading({ priority: "P1" })]);
		const allowed = (await loadSteerGate())(continueCall(), state);
		expect(allowed.verdict).toBe("ALLOW");
		await expect(openAttention(allowed, CHILD_ID, depsOf(harness, state))).rejects.toThrow();
		expect(await attentionOf()).toEqual([]);
	});
});

describe("closing an item retires the document", () => {
	it("removes the item from the waiting-work report, and leaves another item in it", async () => {
		const openAttention = await loadOpenAttention();
		const closeAttention = await loadCloseAttention();
		const harness = await openHost();
		const state = askedState("P2");
		const one = await decide(askedCall(), state, "ASK");
		const two = await decide(askedCall({ text: "Run the linter instead." }), state, "ASK");
		await openAttention(one, CHILD_ID, depsOf(harness, state));
		const kept = await openAttention(two, CHILD_ID, depsOf(harness, state));
		expect(await attentionOf()).toHaveLength(2);
		await closeAttention(harness, one.actionHash);
		expect(await attentionOf()).toEqual([kept]);
	});

	it("stays closed after a host restart", async () => {
		const openAttention = await loadOpenAttention();
		const closeAttention = await loadCloseAttention();
		const first = await openHost();
		const state = askedState("P2");
		const decision = await decide(askedCall(), state, "ASK");
		await openAttention(decision, CHILD_ID, depsOf(first, state));
		await closeAttention(first, decision.actionHash);
		await closeHost(first);
		model = scriptedModel();
		await openHost();
		expect(await attentionOf()).toEqual([]);
	});
});

describe("the reason of an item that a decider answered", () => {
	const URL = "http://127.0.0.1:62610/decide";
	const reasonOf = async (answer: "ASK" | "DENY", detail: string) => {
		const openAttention = await loadOpenAttention();
		const harness = await openHost();
		const state = deniedState("P1");
		const decision = { ...(await decide(askedCall(), state, "DENY")), decidedBy: { url: URL, answer, detail, latencyMs: 1789 } };
		const item = await openAttention(decision, CHILD_ID, { ...depsOf(harness, state), steer: { text: "force-push", now: () => 1 } });
		return (item as { reason?: string } | null)?.reason;
	};

	it("names the verdict once when the detail only repeats it", async () => {
		expect(await reasonOf("DENY", "verdict DENY")).toBe(`Decider ${URL} answered DENY in 1789 ms.`);
	});

	it("keeps a detail that adds to the verdict", async () => {
		expect(await reasonOf("ASK", "allow_probability 0.5")).toBe(`Decider ${URL} answered ASK in 1789 ms (allow_probability 0.5).`);
	});
});
