import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, describe, expect, it, vi } from "vitest";
import { exportOf } from "../test_support/host_modules.ts";
import type { BridgeResult } from "./team_lead_board_contract.ts";
import { LEAD_A, post, savedPosts, type SeatHost, startSeatHost, storeFile } from "./seat_scene.ts";

// Slice 4 of openrig-borrowings: the time of a board call starts when the call runs, and a call that hangs still ends.

/** A board post with one of these texts stays inside its seat turn until the test releases it. */
const slowTurns = vi.hoisted(() => new Map<string, Promise<void>>());

vi.mock("../board_wake/wake_outbox.ts", async (original) => {
	const actual = await original<typeof import("../board_wake/wake_outbox.ts")>();
	const outboxTool: typeof actual.outboxTool = (tool, deps) => {
		const real = actual.outboxTool(tool, deps);
		const execute: typeof real.execute = async (input, api, context) => {
			await slowTurns.get((input as { text?: string }).text ?? "");
			return real.execute(input, api, context);
		};
		return { ...real, execute };
	};
	return { ...actual, outboxTool };
});

/** Keep the turn of the post `text` open. The answer ends it. */
function slowTurn(text: string): () => void {
	const gate = Promise.withResolvers<void>();
	slowTurns.set(text, gate.promise);
	return () => gate.resolve();
}

afterEach(() => slowTurns.clear());

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const raiserOf = async (h: SeatHost, threadId: string) =>
	(await exportOf<(harness: Harness, threadId: string) => Promise<string | undefined>>("../team_lead_board/blocker_threads.ts", "blockerRaiser"))(h.harness, threadId);
const threadOf = async (h: SeatHost, text: string) => (await savedPosts(h)).find((row) => row.text.includes(text))?.threadId;

const BUDGET = 2000;
const UNKNOWN = { v: 1, ok: false, reason: expect.stringMatching(/^outcome unknown/) };

/** Hold each of the next `count` board calls of a seat before it reaches its Durable conversation, each until its `release`. */
function holdSeatCalls(h: SeatHost, count: number) {
	const gates = Array.from({ length: count }, () => ({ release: Promise.withResolvers<void>(), reached: Promise.withResolvers<void>() }));
	const conversation = h.harness.conversation.bind(h.harness);
	let next = 0;
	h.harness.conversation = (async (...args: Parameters<typeof conversation>) => {
		const gate = String(args[0]) === String(h.orchestratorId) ? undefined : gates[next++];
		if (gate !== undefined) {
			gate.reached.resolve();
			await gate.release.promise;
		}
		return conversation(...args);
	}) as typeof conversation;
	return gates.map((gate) => ({ reached: gate.reached.promise, release: () => gate.release.resolve() }));
}

describe("a board call that waits behind another", () => {
	it("is not timed out in the queue, runs after it, and its own time still ends it when it hangs", { timeout: 60_000 }, async () => {
		const h = await startSeatHost(storeFile(), { boardBudgetMs: BUDGET });
		const { threadId } = await post(h, LEAD_A, "seed");
		const reply = (text: string) => h.call(LEAD_A, { action: "reply", thread_id: threadId, text });
		const [hung, waited] = holdSeatCalls(h, 2) as [ReturnType<typeof holdSeatCalls>[number], ReturnType<typeof holdSeatCalls>[number]];
		let answer: BridgeResult | undefined;

		const first = reply("first");
		const second = reply("second").then((result) => (answer = result));
		expect(await first, "a call that hangs still ends").toEqual(UNKNOWN);
		await new Promise((resolve) => setTimeout(resolve, BUDGET / 2));
		expect(answer, "the queued call has no answer past a budget counted from its queueing").toBeUndefined();

		hung.release();
		await waited.reached;
		expect(await second, "it ran, hangs, and ends on its own budget").toEqual(UNKNOWN);
		waited.release();
		expect(await reply("third")).toMatchObject({ ok: true });
		const texts = (await savedPosts(h)).map((row) => row.text);
		expect(texts.filter((text) => text === "second")).toHaveLength(1);
	});

	it("runs when the call ahead never returns, once the budget of that call ends", { timeout: 60_000 }, async () => {
		const h = await startSeatHost(storeFile(), { boardBudgetMs: BUDGET });
		const { threadId } = await post(h, LEAD_A, "seed");
		const reply = (text: string) => h.call(LEAD_A, { action: "reply", thread_id: threadId, text });
		holdSeatCalls(h, 1);

		const [never, behind] = await Promise.all([reply("never"), reply("behind")]);

		expect(never).toEqual(UNKNOWN);
		expect(behind).toMatchObject({ v: 1, ok: true });
		const texts = (await savedPosts(h)).map((row) => row.text);
		expect(texts.filter((text) => text === "behind")).toHaveLength(1);
		expect(texts).not.toContain("never");
	});
});

describe("a call behind one that overruns inside its own turn", () => {
	it("gets its answer when it ran, however long it waited, and then has its own budget", { timeout: 60_000 }, async () => {
		const h = await startSeatHost(storeFile(), { boardBudgetMs: BUDGET });
		const { threadId } = await post(h, LEAD_A, "seed");
		const reply = (text: string) => h.call(LEAD_A, { action: "reply", thread_id: threadId, text });
		const release = slowTurn("overruns");
		const releaseLast = slowTurn("overruns too");

		const first = reply("overruns");
		const behind = [reply("behind one"), reply("behind two")];
		const last = reply("overruns too");
		await pause(7000);
		release();

		expect(await first).toEqual(UNKNOWN);
		for (const result of await Promise.all(behind)) expect(result).toMatchObject({ v: 1, ok: true });
		expect(await last, "a call that waited and then hangs still ends").toEqual(UNKNOWN);
		releaseLast();
		expect(await reply("after")).toMatchObject({ ok: true });
		const texts = (await savedPosts(h)).map((row) => row.text);
		for (const text of ["overruns", "behind one", "behind two", "overruns too"]) expect(texts.filter((one) => one === text)).toHaveLength(1);
	});
});

describe("who raised a blocker, while an earlier call of the lead still runs", () => {
	const blocker = { action: "raise_blocker", problem: "PROBLEM-stuck", tried: "a retry", need: "access" };

	it("is the lead whose blocker call follows an overrunning reply", { timeout: 60_000 }, async () => {
		const h = await startSeatHost(storeFile(), { boardBudgetMs: BUDGET });
		const { threadId } = await post(h, LEAD_A, "seed");
		const [held] = holdSeatCalls(h, 1);

		expect(await h.call(LEAD_A, { action: "reply", thread_id: threadId, text: "held" })).toEqual(UNKNOWN);
		expect(await h.call(LEAD_A, blocker)).toMatchObject({ ok: true });

		expect(await raiserOf(h, (await threadOf(h, "PROBLEM-stuck"))!)).toBe(LEAD_A);
		held!.release();
	});

	it("is nobody for the other post that follows an overrunning blocker, and the lead for the blocker itself", { timeout: 60_000 }, async () => {
		const h = await startSeatHost(storeFile(), { boardBudgetMs: BUDGET });
		const [held] = holdSeatCalls(h, 1);

		expect(await h.call(LEAD_A, blocker)).toEqual(UNKNOWN);
		await h.call(LEAD_A, { action: "post", new_channel_name: "findings", text: "a plain finding", agents_to_notify: ["/root"] });
		const plain = (await savedPosts(h)).find((row) => row.text === "a plain finding")!;
		expect(await raiserOf(h, plain.threadId)).toBeUndefined();

		held!.release();
		await expect.poll(() => threadOf(h, "PROBLEM-stuck"), { timeout: 5000 }).toBeDefined();
		expect(await raiserOf(h, (await threadOf(h, "PROBLEM-stuck"))!)).toBe(LEAD_A);
	});
});

describe("a seat turn that never ends", () => {
	it("answers each call behind it with not run, and submits none of them later", { timeout: 60_000 }, async () => {
		const h = await startSeatHost(storeFile(), { boardBudgetMs: 500 });
		const { threadId } = await post(h, LEAD_A, "seed");
		const reply = (text: string) => h.call(LEAD_A, { action: "reply", thread_id: threadId, text });
		const release = slowTurn("never ends");

		const first = reply("never ends");
		const behind = reply("behind it");
		const later = reply("later");
		expect(await first).toEqual(UNKNOWN);
		const notRun = { v: 1, ok: false, reason: expect.stringMatching(/^not run/) };
		expect(await behind).toEqual(notRun);
		expect(await later).toEqual(notRun);

		release();
		expect(await reply("after")).toMatchObject({ ok: true });
		const texts = (await savedPosts(h)).map((row) => row.text);
		expect(texts).toContain("after");
		expect(texts).not.toContain("behind it");
		expect(texts).not.toContain("later");
	});
});
