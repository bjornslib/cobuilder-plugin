import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { holdStart } from "../goal_delivery/held_start.ts";
import { fakeNotifier, loadOpenAttention } from "../test_support/attention_modules.ts";
import { type Ask, loadIsEscalation, loadOpenAsk } from "../test_support/escalation_modules.ts";
import { loadStartHost, loadWaitingWorkReport } from "../test_support/host_modules.ts";
import { awakeHosts, HOUR, MINUTE, sceneFolder, testClock } from "../test_support/keep_awake_scene.ts";
import { SCRIPTED_MODEL, scriptedModel } from "../test_support/scripted_model.ts";
import { CHILD_ID, loadReplyAskGate, continueCall, CONTINUE_TEXT, stateOf, steerableReading } from "../test_support/steer_gate_modules.ts";
import { context } from "../test_support/transcript_reader.ts";

// Slice 20: a question item. `isEscalation(text)` says whether a text asks the engineer. `openAsk(ask, deps)` opens one attention item for it,
// with the next number of the store and the time it opened, so the sleep rule of board slice 37 counts it.

const NOW = 1_765_700_000_000;
const ASK: Ask = { kind: "question", childId: CHILD_ID, source: "entry:41", text: "Escalate: which store keeps the marks?", reason: "The orchestrator asks you." };

let dir: string;
let storeFile: string;
const open: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "open-ask-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const harness of open.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

async function scene(priority = "P1") {
	const { harness } = await (await loadStartHost())({ storeFile, model: SCRIPTED_MODEL, models: scriptedModel().models });
	open.push(harness);
	const state = stateOf([steerableReading({ priority })]);
	const notifier = (await fakeNotifier(storeFile)).notifier;
	return { harness, state, deps: { harness, state: () => state, now: () => NOW, notifier } };
}

const attention = async () => (await loadWaitingWorkReport())(storeFile).attention as { number?: number; kind?: string; actionHash: string }[];

describe("isEscalation", () => {
	it.each(["Escalate: which store?", "   Escalate: which store?", "Escalate: ask the engineer for the key"])("is true for %j", async (text) => {
		expect((await loadIsEscalation())(text)).toBe(true);
	});

	it.each(["I will not Escalate: this", "Heard. Escalate: which store?", "Escalate which store?", "Escalated: yes", "escalation: which store?", ""])("is false for %j", async (text) => {
		expect((await loadIsEscalation())(text)).toBe(false);
	});
});

describe("openAsk", () => {
	it("opens one question item with the team lead, the text, the reason, the level of its Reading, and the time", async () => {
		const openAsk = await loadOpenAsk();
		const s = await scene("P1");
		const item = await openAsk(ASK, s.deps);
		expect(item).toMatchObject({ kind: "question", childId: CHILD_ID, text: ASK.text, reason: ASK.reason, level: "N0", number: 1, time: NOW });
		expect(item?.actionHash).toEqual(expect.any(String));
		expect(await attention()).toEqual([item]);
	});

	it("opens nothing for a source that already has its item, and a second source gets its own item and number", async () => {
		const openAsk = await loadOpenAsk();
		const s = await scene();
		const first = await openAsk(ASK, s.deps);
		expect(await openAsk(ASK, s.deps)).toBeNull();
		expect(await attention()).toHaveLength(1);
		const second = await openAsk({ ...ASK, source: "entry:52" }, s.deps);
		expect(second?.number).toBe(2);
		expect(second?.actionHash).not.toBe(first?.actionHash);
		expect(await attention()).toHaveLength(2);
	});

	it("opens an item with no team lead as a question, not as a board post", async () => {
		const openAsk = await loadOpenAsk();
		const s = await scene();
		const { childId: _, ...ask } = ASK;
		const item = await openAsk(ask, s.deps);
		expect(item).toMatchObject({ kind: "question", level: "N2" });
		expect(item).not.toHaveProperty("childId");
	});

	it("counts the numbers with the gate items, also one that opened with no steer", async () => {
		const openAsk = await loadOpenAsk();
		const openAttention = await loadOpenAttention();
		const s = await scene();
		const decision = (await loadReplyAskGate())(continueCall({ text: `${CONTINUE_TEXT} Also run the linter.` }), s.state);
		const gate = await openAttention(decision, CHILD_ID, s.deps);
		const asked = await openAsk(ASK, s.deps);
		expect([(gate as { number?: number }).number, asked?.number]).toEqual([1, 2]);
	});
});

describe("an open question or grant item", { timeout: 60_000 }, () => {
	const awakeHost = awakeHosts({ open: fakeOpenProcess, opened, reset: resetOpened });

	it("of a held start keeps the studio awake for less than 8 hours since it opened", async () => {
		const clock = testClock();
		const run = await awakeHost({ dir: await sceneFolder(), clock });
		const awake = await run.keepAwake();
		expect(await awake.tick()).toBe(false);
		const start = { task: "Fix it. secret:API_TOKEN", name: "", secrets: ["API_TOKEN"], repo: null, callKey: "call-1" };
		const { opened: item } = await holdStart(run.host.harness, { start, named: new Set<string>(), from: undefined, now: clock.now });
		expect(item).toMatchObject({ kind: "grant" });
		clock.advance(8 * HOUR - MINUTE);
		expect(await awake.tick()).toBe(true);
		clock.advance(2 * MINUTE);
		expect(await awake.tick()).toBe(false);
	});

	it("keeps the studio awake for less than 8 hours since it opened", async () => {
		const openAsk = await loadOpenAsk();
		const clock = testClock();
		const run = await awakeHost({ dir: await sceneFolder(), clock });
		const awake = await run.keepAwake();
		const deps = { harness: run.host.harness, state: () => stateOf([]), now: clock.now, notifier: (await fakeNotifier(run.storeFile)).notifier };
		expect(await openAsk(ASK, deps)).not.toBeNull();
		clock.advance(3 * HOUR);
		expect(await awake.tick()).toBe(true);
		clock.advance(5 * HOUR - MINUTE);
		expect(await awake.tick()).toBe(true);
		clock.advance(2 * MINUTE);
		expect(await awake.tick()).toBe(false);
	});
});
