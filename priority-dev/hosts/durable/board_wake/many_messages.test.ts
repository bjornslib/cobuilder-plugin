import { spawn } from "node:child_process";
import { join } from "node:path";
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { describe, expect, it, onTestFinished } from "vitest";
import { isIdle, textsOf } from "../test_support/transcript_reader.ts";
import { HOLD, holdingModel, holdTurn, longText, postMany, textOf } from "./busy_orchestrator.ts";
import { LEADS, startSteerHost, type Steer, type SteerHostOptions } from "./steer_scene.ts";
import { START, testClock, type TestClock, wakeRequestIds } from "./wake_host.ts";
import { WakeOutbox } from "./wake_outbox.ts";
import { blocks, type Host, LEAD_A, openHost, post, saved, storeFile } from "./wake_scene.ts";

// Slice 4 of openrig-borrowings: a busy agent gets every waiting message together in its next turn, and none is lost or repeated.

const TIMEOUT = 180_000;
const [A, B] = LEADS;
/** Set MANY_MESSAGES=10000 to measure the figure of the slice. */
const COUNT = Number(process.env.MANY_MESSAGES ?? 300);
const THREADS = 5;
const pause = () => new Promise((resolve) => setTimeout(resolve, 20));

/** Let time pass, so that each timer of the host fires and each send ends. */
async function settle(clock: TestClock, rounds = 25): Promise<void> {
	for (let i = 0; i < rounds; i++) {
		clock.advance(6000);
		await pause();
	}
}

/** The orchestrator ends its turns, and no wake input follows any more. */
async function drained(h: Host): Promise<void> {
	for (let i = 0; i < 250 && ((await h.inputs()).length === 0 || !(await isIdle(h.harness, h.orchestratorId))); i++) await settle(h.clock, 1);
	await settle(h.clock);
}

/** Exactly one wake input, which holds each post once, in post order, with its thread. */
async function expectOneInput(h: Host, threadOf: string[]): Promise<void> {
	const inputs = await h.inputs();
	expect(inputs.length, "wake inputs").toBe(1);
	const got = blocks(inputs[0]!);
	expect(got.map((block) => block.text)).toEqual(threadOf.map((_, at) => textOf(at)));
	expect(got.map((block) => block.thread)).toEqual(threadOf);
	expect(new Set(threadOf).size).toBe(THREADS);
}

describe("a busy orchestrator", () => {
	it(`gets the ${COUNT} messages that arrived in one hour of one turn together, in one next turn`, { timeout: COUNT > 1000 ? 3_600_000 : TIMEOUT }, async () => {
		const model = holdingModel();
		const h = await openHost(storeFile(), testClock(), { models: model.models });
		await holdTurn(h);
		await model.held;
		const every = Math.floor(3_600_000 / COUNT);
		const threadOf = await postMany(h, [A, B], COUNT, THREADS, () => h.clock.advance(every));
		await settle(h.clock);
		expect(wakeRequestIds(h.store), "the messages wait while the turn runs").toEqual([]);

		model.release();
		await drained(h);
		await expectOneInput(h, threadOf);
		expect(model.requests.length - model.requests.indexOf(HOLD) - 1, "turns after the busy one").toBe(1);
		expect(wakeRequestIds(h.store)).toHaveLength(1);
	});
});

// `core` imports its files with no extension. Vitest resolves that and plain Node does not, so the child adds ".ts" itself.
const RESOLVE_TS = `data:text/javascript,import{registerHooks}from"node:module";registerHooks({resolve(s,c,next){try{return next(s,c)}catch(e){if(s.startsWith("."))return next(s+".ts",c);throw e}}})`;

async function killedAt(scenario: "waiting" | "after-send", count: number, size = 0): Promise<{ store: string; threadOf: string[] }> {
	const store = storeFile();
	const script = join(import.meta.dirname, "killable_many_host.ts");
	const child = spawn(process.execPath, ["--import", RESOLVE_TS, script, store, scenario, String(count), String(size)], { stdio: ["ignore", "pipe", "pipe"], timeout: 120_000 });
	let out = "";
	let errors = "";
	child.stdout.on("data", (chunk: Buffer) => (out += chunk));
	child.stderr.on("data", (chunk: Buffer) => (errors += chunk));
	const signal = await new Promise<NodeJS.Signals | null>((resolve) => child.once("close", (_code, ended) => resolve(ended)));
	expect(signal, errors).toBe("SIGKILL");
	return { store, threadOf: JSON.parse(/^THREADS (.*)$/m.exec(out)![1]!) as string[] };
}

describe("a host kill with many messages for a busy orchestrator", () => {
	it.each(["waiting", "after-send"] as const)("%s: the restarted host shows each message exactly once, in one input", { timeout: TIMEOUT }, async (scenario) => {
		const { store, threadOf } = await killedAt(scenario, 100);
		expect(wakeRequestIds(store).length, "what the dead host sent").toBe(scenario === "waiting" ? 0 : 1);

		// The turn that the dead host left open runs again, and this model does not hold it.
		const model = holdingModel();
		model.release();
		const next = await openHost(store, testClock(START + 7_200_000), { models: model.models });
		await drained(next);
		await expectOneInput(next, threadOf);
		expect(wakeRequestIds(store)).toHaveLength(1);
	});
});

/** The most characters of posts that one input to the orchestrator holds. */
const LIMIT = 200_000;
/** Six posts of this size fit into one input, also with the block around each, and seven do not. */
const SIZE = 30_000;

/** Wait until the inputs hold `count` blocks and the orchestrator is idle, then let more time pass. */
async function allArrive(h: Host, count: number): Promise<string[][]> {
	const arrived = async () => (await h.inputs()).flatMap(blocks).length;
	for (let i = 0; i < 250 && ((await arrived()) < count || !(await isIdle(h.harness, h.orchestratorId))); i++) await settle(h.clock, 1);
	await settle(h.clock);
	return (await h.inputs()).map((input) => blocks(input).map((block) => block.text));
}

/** The posts of `SIZE` characters, `perInput` of them in each input in turn, in post order. */
function expectSplit(inputs: string[][], perInput: number[]): void {
	expect(inputs.map((texts) => texts.length), "posts of each input").toEqual(perInput);
	expect(inputs.flat()).toEqual(Array.from({ length: perInput.reduce((a, b) => a + b) }, (_, at) => longText(SIZE)(at)));
	for (const texts of inputs) expect(texts.join("").length).toBeLessThanOrEqual(LIMIT);
}

describe("more posts than one input holds", () => {
	it.each([
		{ count: 6, perInput: [6] },
		{ count: 15, perInput: [6, 6, 3] },
	])("$count posts of 30,000 characters arrive as inputs of $perInput posts, in order", { timeout: TIMEOUT }, async ({ count, perInput }) => {
		const model = holdingModel();
		const h = await openHost(storeFile(), testClock(), { models: model.models });
		await holdTurn(h);
		await model.held;
		await postMany(h, [A, B], count, THREADS, () => h.clock.advance(6000), longText(SIZE));
		model.release();
		expectSplit(await allArrive(h, count), perInput);
		expect(wakeRequestIds(h.store)).toHaveLength(perInput.length);
	});

	it("does not split a post that alone is longer than an input holds", { timeout: TIMEOUT }, async () => {
		const model = holdingModel();
		const h = await openHost(storeFile(), testClock(), { models: model.models });
		await holdTurn(h);
		await model.held;
		await post(h, LEAD_A, "before");
		h.clock.advance(1);
		// Board refuses a post this long, so the test puts it into the outbox itself.
		const long = "y".repeat(LIMIT + 50_000);
		await h.harness.commit(async (tx) => {
			(await tx.doc(WakeOutbox)).entries["long"] = { id: "long", thread: "thread-long", author: LEAD_A, notify: ["/root"], text: long, at: h.clock.now() };
		}, BACKGROUND_CONTEXT);
		h.clock.advance(1);
		await post(h, LEAD_A, "after");
		h.clock.advance(6000);
		model.release();
		const inputs = await allArrive(h, 3);
		expect(inputs.map((texts) => texts.map((text) => text.length))).toEqual([["before".length], [long.length], ["after".length]]);
		expect(inputs.flat()).toEqual(["before", long, "after"]);
	});

	it("repeats and loses nothing across a kill between two inputs", { timeout: TIMEOUT }, async () => {
		const { store } = await killedAt("after-send", 15, SIZE);
		expect(wakeRequestIds(store), "what the dead host sent").toHaveLength(1);

		const model = holdingModel();
		model.release();
		const next = await openHost(store, testClock(START + 7_200_000), { models: model.models });
		expectSplit(await allArrive(next, 15), [6, 6, 3]);
		expect(wakeRequestIds(store)).toHaveLength(3);
	});
});

/** A host whose team leads are busy or idle as `running` says. `stop` ends the run of one lead. */
async function openLeads(store: string, clock: TestClock, running: Set<string>, more: SteerHostOptions["route"] = {}, models?: SteerHostOptions["models"]) {
	let handler: ((stop: { childId: string; leafId: string }) => Promise<void>) | undefined;
	const route: SteerHostOptions["route"] = { turnRunning: (childId) => running.has(childId), onStop: (next) => void (handler = next), ...more };
	const host = await startSteerHost(store, clock, { route, ...(models === undefined ? {} : { models }) });
	let closed = false;
	const close = async () => {
		if (!closed) await host.close();
		closed = true;
	};
	onTestFinished(close);
	const stop = async (childId: string) => {
		running.delete(childId);
		// The fake machine has no session file, so the handler may reject after the host saw the stop.
		await handler!({ childId, leafId: "leaf-after-many" }).catch(() => {});
	};
	return { ...host, store, clock, close, stop };
}

/** Lead A posts `count` times into `THREADS` threads and names lead B. It answers the thread ids. */
async function postToLead(h: Awaited<ReturnType<typeof openLeads>>, count: number): Promise<string[]> {
	const notify = [h.addresses[B]!];
	const threadIds: string[] = [];
	for (let at = 0; at < count; at++) {
		const text = textOf(at);
		if (at < THREADS) {
			await h.call(A, { action: "post", new_channel_name: "findings", text, agents_to_notify: notify });
			threadIds.push((await saved(h as unknown as Host, text)).threadId);
		} else await h.call(A, { action: "reply", thread_id: threadIds[at % THREADS]!, text, agents_to_notify: notify });
		h.clock.advance(6000);
	}
	await settle(h.clock);
	return threadIds;
}

function expectOneLine(steers: Steer[], threadIds: string[]): void {
	expect(steers.length, "steers").toBe(1);
	const [{ childId, text }] = steers as [Steer];
	expect(childId).toBe(B);
	expect(text).not.toContain("\n");
	expect(text).not.toContain("message ");
	for (const threadId of threadIds) expect(text).toContain(threadId);
}

describe("a busy team lead", () => {
	it("gets no steer while its run is open, then one line that names each thread with news", { timeout: TIMEOUT }, async () => {
		const h = await openLeads(storeFile(), testClock(), new Set([B]));
		const threadIds = await postToLead(h, 100);
		expect(h.steers, "while the lead is busy").toEqual([]);

		await h.stop(B);
		for (let i = 0; i < 100 && h.steers.length === 0; i++) await settle(h.clock, 1);
		await settle(h.clock);
		expectOneLine(h.steers, threadIds);
	});

	it("loses no thread when the host restarts while it is busy", { timeout: TIMEOUT }, async () => {
		const before = await openLeads(storeFile(), testClock(), new Set([B]));
		const threadIds = await postToLead(before, 20);
		await before.close();

		const h = await openLeads(before.store, testClock(START + 7_200_000), new Set());
		for (let i = 0; i < 100 && h.steers.length === 0; i++) await settle(h.clock, 1);
		await settle(h.clock);
		expectOneLine([...before.steers, ...h.steers], threadIds);
	});
});

const notices = async (h: Awaited<ReturnType<typeof openLeads>>) => (await textsOf(h.harness, h.orchestratorId, "user")).filter((text) => text.includes("does not run"));

async function noticed(h: Awaited<ReturnType<typeof openLeads>>): Promise<string[]> {
	for (let i = 0; i < 100 && (await notices(h)).length === 0; i++) await settle(h.clock, 1);
	await settle(h.clock);
	return notices(h);
}

/** One notice, which names each thread once. */
function expectOneNotice(found: string[], threadIds: string[]): void {
	expect(found, "notices").toHaveLength(1);
	for (const threadId of threadIds) expect(found[0]!.split(threadId), threadId).toHaveLength(2);
}

describe("a team lead that does not run", () => {
	it("refuses a joined line, and the orchestrator hears every thread of it", { timeout: TIMEOUT }, async () => {
		const stopped = new Set<string>();
		const running = new Set([B]);
		const route = { running: (childId: string) => !stopped.has(childId), steer: async () => (stopped.add(B), "refused" as const) };
		const h = await openLeads(storeFile(), testClock(), running, route);
		const threadIds = await postToLead(h, 20);
		await h.stop(B);
		expectOneNotice(await noticed(h), threadIds);
	});

	it("gets 50 posts during one orchestrator turn as one notice in one next turn", { timeout: TIMEOUT }, async () => {
		const model = holdingModel();
		const h = await openLeads(storeFile(), testClock(), new Set(), { running: (childId) => childId !== B }, model.models);
		await holdTurn(h);
		await model.held;
		const threadIds = await postToLead(h, 50);
		expect(await notices(h), "while the orchestrator is busy").toEqual([]);
		model.release();
		expectOneNotice(await noticed(h), threadIds);
		expect(model.requests.length - model.requests.indexOf(HOLD) - 1, "turns after the busy one").toBe(1);
	});

	it("after a restart gets one notice for the steers that waited, and a third host tells nothing", { timeout: TIMEOUT }, async () => {
		const before = await openLeads(storeFile(), testClock(), new Set([B]));
		const threadIds = await postToLead(before, 30);
		await before.close();

		const gone = { running: () => false };
		const next = await openLeads(before.store, testClock(START + 7_200_000), new Set(), gone);
		expectOneNotice(await noticed(next), threadIds);
		expect([...before.steers, ...next.steers]).toEqual([]);
		await next.close();

		const third = await openLeads(before.store, testClock(START + 14_400_000), new Set(), gone);
		await settle(third.clock);
		expect(await notices(third)).toHaveLength(1);
	});
});

describe("a lead process that ends during its run", () => {
	it("calls no stop, and its kept steers still reach the orchestrator", { timeout: TIMEOUT }, async () => {
		const running = new Set([B]);
		const gone = new Set<string>();
		let exit: ((exit: { childId: string }) => void | Promise<void>) | undefined;
		const h = await openLeads(storeFile(), testClock(), running, { running: (childId) => !gone.has(childId), onExit: (next) => void (exit = next) });
		const threadIds = await postToLead(h, 10);
		expect(await notices(h)).toEqual([]);

		running.delete(B);
		gone.add(B);
		expect(exit, "the host must give route.onExit a handler").toBeDefined();
		await exit!({ childId: B });
		expectOneNotice(await noticed(h), threadIds);
	});
});
