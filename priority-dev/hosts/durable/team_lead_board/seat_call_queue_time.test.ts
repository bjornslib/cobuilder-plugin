import { describe, expect, it } from "vitest";
import type { BridgeResult } from "./team_lead_board_contract.ts";
import { LEAD_A, post, savedPosts, type SeatHost, startSeatHost, storeFile } from "./seat_scene.ts";

// Slice 4 of openrig-borrowings: the time of a board call starts when the call runs, and a call that hangs still ends.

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
