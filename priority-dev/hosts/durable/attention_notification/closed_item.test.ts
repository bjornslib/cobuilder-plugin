import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineDocFamily, type Harness, type Transaction } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeNotifier, loadOpenAttention } from "../test_support/attention_modules.ts";
import { closedRecords, loadCloseItem } from "../test_support/closed_item_modules.ts";
import { type Ask, loadOpenAsk } from "../test_support/escalation_modules.ts";
import { loadStartHost, loadWaitingWorkReport } from "../test_support/host_modules.ts";
import { SCRIPTED_MODEL, scriptedModel } from "../test_support/scripted_model.ts";
import { CHILD_ID, continueCall, loadReplyAskGate, stateOf, steerableReading } from "../test_support/steer_gate_modules.ts";
import { context } from "../test_support/transcript_reader.ts";

// Slice 21: `closeItem` keeps one record of a closed item with one reason, its time, and the answer. A second close never changes it.

const NOW = 1_765_700_000_000;
const ASK: Ask = { kind: "question", childId: CHILD_ID, source: "entry:41", text: "Escalate: which store keeps the marks?", reason: "The orchestrator asks you." };
const ANSWERED = { reason: "answered", by: "engineer", closedAt: NOW + 5_000, answer: "The session store." } as const;
const LATER = { reason: "denied", by: "host", closedAt: NOW + 9_000, answer: "Another answer." } as const;

let dir: string;
let storeFile: string;
const open: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "closed-item-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const harness of open.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

async function boot() {
	const { harness } = await (await loadStartHost())({ storeFile, model: SCRIPTED_MODEL, models: scriptedModel().models });
	open.push(harness);
	const notifier = (await fakeNotifier(storeFile)).notifier;
	const deps = { harness, state: () => stateOf([steerableReading()]), now: () => NOW, notifier };
	return { harness, deps };
}

async function ask(h: Awaited<ReturnType<typeof boot>>, source = ASK.source) {
	const item = await (await loadOpenAsk())({ ...ASK, source }, h.deps);
	return item!;
}

const attention = async () => (await loadWaitingWorkReport())(storeFile).attention as { actionHash: string }[];

/** `tx` that dies when it retires a document. */
const dyingAtRetire = (tx: Transaction) =>
	new Proxy(tx, {
		get(target, key) {
			if (key === "retireDoc") return () => Promise.reject(new Error("fake: the host died"));
			const value = Reflect.get(target, key) as unknown;
			return typeof value === "function" ? value.bind(target) : value;
		},
	});

/** `harness` of a host that dies: after `commits` more commits, or inside the commit that retires a document. */
function dying(harness: Harness, commits: number | "at the retire"): Harness {
	let left = commits === "at the retire" ? Number.POSITIVE_INFINITY : commits;
	const commit: Harness["commit"] = (change, ctx) => {
		if (left-- === 0) return Promise.reject(new Error("fake: the host died"));
		return harness.commit((tx) => change(commits === "at the retire" ? dyingAtRetire(tx) : tx), ctx);
	};
	return { snapshot: harness.snapshot.bind(harness), commit } as unknown as Harness;
}

describe("closeItem", () => {
	it("keeps the item with its reason, who closed it, the time, and the answer, and the item is open no more", async () => {
		const closeItem = await loadCloseItem();
		const h = await boot();
		const item = await ask(h);
		const record = await closeItem(h.harness, item.actionHash, ANSWERED);
		expect(record).toMatchObject({ ...ANSWERED, item: { actionHash: item.actionHash, kind: "question", childId: CHILD_ID, number: 1, time: NOW, text: ASK.text } });
		expect(await closedRecords(storeFile)).toEqual([record]);
		expect(await attention()).toEqual([]);
	});

	it.each([
		["before its first commit", 0, { open: 1, records: 0 }],
		["after its first commit", 1, { open: 0, records: 1 }],
		["inside the commit, at the retire", "at the retire", { open: 1, records: 0 }],
	] as const)("leaves the item open with no record, or closed with its record, when the host dies %s", async (_when, commits, left) => {
		const closeItem = await loadCloseItem();
		const h = await boot();
		const item = await ask(h);
		await closeItem(dying(h.harness, commits), item.actionHash, ANSWERED).catch(() => {});
		await open.pop()!.close(context);
		expect({ open: (await attention()).length, records: (await closedRecords(storeFile)).length }).toEqual(left);
	});

	it("gives null to a second close and keeps the first reason, time, and answer", async () => {
		const closeItem = await loadCloseItem();
		const h = await boot();
		const item = await ask(h);
		await closeItem(h.harness, item.actionHash, ANSWERED);
		const first = await closedRecords(storeFile);
		expect(await closeItem(h.harness, item.actionHash, LATER)).toBeNull();
		expect(await closedRecords(storeFile)).toEqual(first);
		expect(first).toEqual([expect.objectContaining(ANSWERED)]);
	});

	it("gives one record for two closes at once", async () => {
		const closeItem = await loadCloseItem();
		const h = await boot();
		const item = await ask(h);
		const results = await Promise.all([closeItem(h.harness, item.actionHash, ANSWERED), closeItem(h.harness, item.actionHash, LATER)]);
		const won = results.filter((result) => result !== null);
		expect(won).toHaveLength(1);
		expect(await closedRecords(storeFile)).toEqual(won);
	});

	it("writes nothing for an action hash with no open item, and leaves the open item", async () => {
		const closeItem = await loadCloseItem();
		const h = await boot();
		const item = await ask(h);
		expect(await closeItem(h.harness, "no-such-hash", ANSWERED)).toBeNull();
		expect(await closedRecords(storeFile)).toEqual([]);
		expect((await attention()).map((found) => found.actionHash)).toEqual([item.actionHash]);
	});

	it("keeps both records of an action hash that opened again, and never changes the first", async () => {
		const closeItem = await loadCloseItem();
		const openAttention = await loadOpenAttention();
		const gate = await loadReplyAskGate();
		const h = await boot();
		const reading = steerableReading();
		const decision = gate({ childId: CHILD_ID, text: "Ship it.", followsD1: false, readingHash: reading.readingHash }, stateOf([reading]));
		expect(decision.verdict, "a blocked steer of the fixture").not.toBe("ALLOW");
		await openAttention(decision, CHILD_ID, h.deps);
		await closeItem(h.harness, decision.actionHash, { ...ANSWERED, reason: "allowed" });
		await openAttention(decision, CHILD_ID, h.deps);
		await closeItem(h.harness, decision.actionHash, LATER);
		const records = (await closedRecords(storeFile)).sort((a, b) => a.closedAt - b.closedAt);
		expect(records.map((record) => [record.item.number, record.reason, record.answer])).toEqual([
			[1, "allowed", ANSWERED.answer],
			[2, "denied", LATER.answer],
		]);
	});

	it("keeps the record after a host restart, and gives null to a close then", async () => {
		const closeItem = await loadCloseItem();
		const h = await boot();
		const item = await ask(h);
		await closeItem(h.harness, item.actionHash, ANSWERED);
		await open.pop()!.close(context);
		expect(await closedRecords(storeFile), "with no host").toEqual([expect.objectContaining(ANSWERED)]);
		const next = await boot();
		expect(await closeItem(next.harness, item.actionHash, LATER)).toBeNull();
		expect(await closedRecords(storeFile)).toEqual([expect.objectContaining(ANSWERED)]);
	});
});

/** The attention items as an older host kept them: the same document kind, retired with no record. */
const OlderItems = defineDocFamily<{ actionHash: string }, { actionHash: string }>({
	kind: "priority.attention_item",
	version: 1,
	family: true,
	scope: "session",
	initial: (seed) => seed,
	checkpointWhen: () => false,
});

describe("a store of an older host", () => {
	it("opens with items that closed with no record, lists none, and records the next close", async () => {
		const closeItem = await loadCloseItem();
		const older = await boot();
		const gone = await ask(older, "entry:1");
		const still = await ask(older, "entry:2");
		await older.harness.commit((tx) => tx.retireDoc(OlderItems, gone.actionHash), context);
		await open.pop()!.close(context);
		const h = await boot();
		expect(await closedRecords(storeFile)).toEqual([]);
		expect((await attention()).map((found) => found.actionHash)).toEqual([still.actionHash]);
		expect(await closeItem(h.harness, gone.actionHash, ANSWERED)).toBeNull();
		await closeItem(h.harness, still.actionHash, ANSWERED);
		expect((await closedRecords(storeFile)).map((record) => record.item.number)).toEqual([2]);
	});

	it("closes an open item that has no number, text, or time", async () => {
		const closeItem = await loadCloseItem();
		const older = await boot();
		await older.harness.commit(async (tx) => void (await tx.doc(OlderItems, "old-hash", { actionHash: "old-hash" })), context);
		expect(await closeItem(older.harness, "old-hash", ANSWERED)).toMatchObject({ ...ANSWERED, item: { actionHash: "old-hash" } });
		expect(await closedRecords(storeFile)).toHaveLength(1);
	});
});
