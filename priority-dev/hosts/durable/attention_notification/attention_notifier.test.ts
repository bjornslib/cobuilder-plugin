import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeNotifier, loadAttentionOnBlocked, loadCloseAttention, type NotifyDeps } from "../test_support/attention_modules.ts";
import { authorizationRecordsOf } from "../test_support/authorization_records.ts";
import { loadStartHost, loadWaitingWorkReport } from "../test_support/host_modules.ts";
import { fakeProcessPort } from "../test_support/process_port.ts";
import { SCRIPTED_MODEL, scriptedModel, type ScriptedModel } from "../test_support/scripted_model.ts";
import {
	CHILD_ID,
	CONTINUE_TEXT,
	continueCall,
	transcriptRefOf,
	type GateDecision,
	loadReplyAskGate,
	loadSteerTeamLead,
	type OrchestratorState,
	type SteerCall,
	sessionTextAt,
	stateOf,
	steerableReading,
	TEAM_LEAD_FILE,
} from "../test_support/steer_gate_modules.ts";
import { context } from "../test_support/transcript_reader.ts";

// Slice 12, the notifier. `attentionOnBlocked(deps)` is the adapter for the seam `deps.onBlocked(decision, childId)` of `steerTeamLead` (slice 9):
// it opens the attention item (`openAttention`), and when the item is new it calls `deps.notifier.send(item)` once. A repeat of the same action hash
// opens nothing and sends nothing, also after a host restart on the same store. The item is open in the store before the send, so a send that
// fails leaves the item in the waiting-work report. A failed send is reported: the adapter rejects, and `steerTeamLead` (which awaits `onBlocked`) rejects with it.
// `steerTeamLead` itself is unchanged: ASK and DENY still send nothing and write no authorization record.

let dir: string;
let storeFile: string;
let model: ScriptedModel;
const open: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "attention-notifier-"));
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

const askedState = (priority: string | null = "P2") => stateOf([steerableReading({ priority })]);
const askedCall = (overrides: Partial<SteerCall> = {}) => continueCall({ text: `${CONTINUE_TEXT} Also run the linter.`, ...overrides });
const deniedState = (priority: string | null = "P1") => stateOf([steerableReading({ needs_human: true, priority })]);

async function decide(call: SteerCall, state: OrchestratorState, verdict: "ASK" | "DENY"): Promise<GateDecision> {
	// A reply of the orchestrator passes by orchestrator-reply since 2026-12-15 (ADR-0054): the ASK scenes use a policy where that rule says ASK.
	const decision = (await loadReplyAskGate())(call, state);
	expect(decision.verdict).toBe(verdict);
	return decision;
}

const attentionOf = async () => (await loadWaitingWorkReport())(storeFile).attention;

describe("an ASK or a DENY is sent once, at the level of its item", () => {
	it("sends one item for an ASK, with the level of the Reading priority", async () => {
		const attentionOnBlocked = await loadAttentionOnBlocked();
		const harness = await openHost();
		const { notifier, sent } = await fakeNotifier(storeFile);
		const state = askedState("P2");
		const decision = await decide(askedCall(), state, "ASK");
		await attentionOnBlocked({ harness, state: () => state, notifier })(decision, CHILD_ID);
		expect(sent).toMatchObject([
			{ childId: CHILD_ID, level: "N1", verdict: "ASK", ruleId: decision.ruleId, actionHash: decision.actionHash },
		]);
	});

	it("sends one item for a DENY, at N0 for the Reading priority P1", async () => {
		const attentionOnBlocked = await loadAttentionOnBlocked();
		const harness = await openHost();
		const { notifier, sent } = await fakeNotifier(storeFile);
		const state = deniedState("P1");
		const decision = await decide(continueCall(), state, "DENY");
		await attentionOnBlocked({ harness, state: () => state, notifier })(decision, CHILD_ID);
		expect(sent).toMatchObject([
			{ childId: CHILD_ID, level: "N0", verdict: "DENY", ruleId: decision.ruleId, actionHash: decision.actionHash },
		]);
	});

	it("sends the item that the store holds: the same value, and it is already open at the moment of the send", async () => {
		const attentionOnBlocked = await loadAttentionOnBlocked();
		const harness = await openHost();
		const { notifier, sent, attentionAtSend } = await fakeNotifier(storeFile);
		const state = askedState("P3");
		await attentionOnBlocked({ harness, state: () => state, notifier })(await decide(askedCall(), state, "ASK"), CHILD_ID);
		expect(sent).toHaveLength(1);
		expect(attentionAtSend).toEqual([[sent[0]]]);
		expect(await attentionOf()).toEqual([sent[0]]);
	});

	it("sends one item for each action hash: two different steers give two sends", async () => {
		const attentionOnBlocked = await loadAttentionOnBlocked();
		const harness = await openHost();
		const { notifier, sent } = await fakeNotifier(storeFile);
		const state = askedState("P2");
		const onBlocked = attentionOnBlocked({ harness, state: () => state, notifier });
		await onBlocked(await decide(askedCall(), state, "ASK"), CHILD_ID);
		await onBlocked(await decide(askedCall({ text: "Run the linter instead." }), state, "ASK"), CHILD_ID);
		expect(sent).toHaveLength(2);
		expect(new Set(sent.map((item) => item.actionHash)).size).toBe(2);
		expect(await attentionOf()).toHaveLength(2);
	});
});

describe("a repeat of the same action hash sends nothing", () => {
	it("sends once for the same decision twice, and the store holds one item", async () => {
		const attentionOnBlocked = await loadAttentionOnBlocked();
		const harness = await openHost();
		const { notifier, sent } = await fakeNotifier(storeFile);
		const state = askedState("P2");
		const decision = await decide(askedCall(), state, "ASK");
		const onBlocked = attentionOnBlocked({ harness, state: () => state, notifier });
		await onBlocked(decision, CHILD_ID);
		await onBlocked(decision, CHILD_ID);
		expect(sent).toHaveLength(1);
		expect(await attentionOf()).toHaveLength(1);
	});

	it("sends nothing for a repeat through a second adapter on the same store", async () => {
		const attentionOnBlocked = await loadAttentionOnBlocked();
		const harness = await openHost();
		const { notifier, sent } = await fakeNotifier(storeFile);
		const state = askedState("P2");
		const decision = await decide(askedCall(), state, "ASK");
		await attentionOnBlocked({ harness, state: () => state, notifier })(decision, CHILD_ID);
		await attentionOnBlocked({ harness, state: () => state, notifier })(decision, CHILD_ID);
		expect(sent).toHaveLength(1);
	});

	it("sends nothing for a repeat after a host restart on the same store", async () => {
		const attentionOnBlocked = await loadAttentionOnBlocked();
		const first = await openHost();
		const before = await fakeNotifier(storeFile);
		const state = askedState("P2");
		const decision = await decide(askedCall(), state, "ASK");
		await attentionOnBlocked({ harness: first, state: () => state, notifier: before.notifier })(decision, CHILD_ID);
		expect(before.sent).toHaveLength(1);
		await closeHost(first);
		model = scriptedModel();
		const second = await openHost();
		const after = await fakeNotifier(storeFile);
		await attentionOnBlocked({ harness: second, state: () => state, notifier: after.notifier })(decision, CHILD_ID);
		expect(after.sent).toEqual([]);
		expect(await attentionOf()).toHaveLength(1);
	});
});

describe("a closed item is not listed", () => {
	it("leaves the waiting-work report when closeAttention retires it, and the close sends nothing", async () => {
		const attentionOnBlocked = await loadAttentionOnBlocked();
		const closeAttention = await loadCloseAttention();
		const harness = await openHost();
		const { notifier, sent } = await fakeNotifier(storeFile);
		const state = askedState("P2");
		const decision = await decide(askedCall(), state, "ASK");
		await attentionOnBlocked({ harness, state: () => state, notifier })(decision, CHILD_ID);
		expect(await attentionOf()).toHaveLength(1);
		await closeAttention(harness, decision.actionHash);
		expect(await attentionOf()).toEqual([]);
		expect(sent).toHaveLength(1);
	});
});

describe("a failed send is reported and leaves the item open", () => {
	it("rejects with the error of the notifier, and the item stays in the waiting-work report", async () => {
		const attentionOnBlocked = await loadAttentionOnBlocked();
		const harness = await openHost();
		const { notifier, sent } = await fakeNotifier(storeFile, new Error("the notifier is down"));
		const state = askedState("P1");
		const decision = await decide(askedCall(), state, "ASK");
		await expect(attentionOnBlocked({ harness, state: () => state, notifier })(decision, CHILD_ID)).rejects.toThrow("the notifier is down");
		expect(sent).toHaveLength(1);
		expect(await attentionOf()).toEqual([expect.objectContaining({ actionHash: decision.actionHash, level: "N0", verdict: "ASK" })]);
	});
});

describe("on the seam of steerTeamLead", () => {
	const NOW = 1_700_000_000_000;

	async function steerWith(harness: Harness, state: OrchestratorState, call: SteerCall, notifier: NotifyDeps["notifier"]) {
		const steerTeamLead = await loadSteerTeamLead();
		const attentionOnBlocked = await loadAttentionOnBlocked();
		const steers: string[] = [];
		const route = {
			async steer(_childId: string, text: string) {
				steers.push(text);
				return "queued" as const;
			},
		};
		const deps = {
			state: () => state,
			route,
			harness,
			ports: fakeProcessPort({ [TEAM_LEAD_FILE]: sessionTextAt() }).port,
			now: () => NOW,
			steerId: "call-1",
			transcriptRef: transcriptRefOf,
			gate: await loadReplyAskGate(),
			onBlocked: attentionOnBlocked({ harness, state: () => state, notifier }),
		};
		return { outcome: () => steerTeamLead(call, deps), steers };
	}

	it("opens and sends one item for an ASK, returns blocked, sends no steer, and writes no authorization record", async () => {
		const harness = await openHost();
		const { notifier, sent } = await fakeNotifier(storeFile);
		const call = askedCall();
		const state = askedState("P2");
		const decision = await decide(call, state, "ASK");
		const { outcome, steers } = await steerWith(harness, state, call, notifier);
		expect(await outcome()).toBe("blocked");
		expect(steers).toEqual([]);
		expect(authorizationRecordsOf(storeFile)).toEqual([]);
		expect(sent).toEqual([expect.objectContaining({ verdict: "ASK", level: "N1", actionHash: decision.actionHash, childId: CHILD_ID })]);
		expect(await attentionOf()).toEqual(sent);
	});

	it("opens and sends one item for a DENY", async () => {
		const harness = await openHost();
		const { notifier, sent } = await fakeNotifier(storeFile);
		const call = continueCall();
		const state = deniedState("P1");
		const decision = await decide(call, state, "DENY");
		const { outcome, steers } = await steerWith(harness, state, call, notifier);
		expect(await outcome()).toBe("blocked");
		expect(steers).toEqual([]);
		expect(sent).toEqual([expect.objectContaining({ verdict: "DENY", level: "N0", actionHash: decision.actionHash })]);
	});

	it("sends one item when the orchestrator asks for the same blocked steer twice", async () => {
		const harness = await openHost();
		const { notifier, sent } = await fakeNotifier(storeFile);
		const { outcome } = await steerWith(harness, askedState("P2"), askedCall(), notifier);
		expect(await outcome()).toBe("blocked");
		expect(await outcome()).toBe("blocked");
		expect(sent).toHaveLength(1);
		expect(await attentionOf()).toHaveLength(1);
	});

	it("opens no item and sends nothing for an ALLOW", async () => {
		const harness = await openHost();
		const { notifier, sent } = await fakeNotifier(storeFile);
		const state = stateOf([steerableReading({ priority: "P2" })]);
		const { outcome, steers } = await steerWith(harness, state, continueCall(), notifier);
		expect(await outcome()).toBe("sent");
		expect(steers).toHaveLength(1);
		expect(sent).toEqual([]);
		expect(await attentionOf()).toEqual([]);
	});

	it("rejects with the error of a failed send, and the item stays open", async () => {
		const harness = await openHost();
		const { notifier } = await fakeNotifier(storeFile, new Error("the notifier is down"));
		const { outcome, steers } = await steerWith(harness, askedState("P2"), askedCall(), notifier);
		await expect(outcome()).rejects.toThrow("the notifier is down");
		expect(steers).toEqual([]);
		expect(await attentionOf()).toHaveLength(1);
	});
});
