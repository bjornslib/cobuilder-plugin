import { afterEach, describe, expect, it } from "vitest";
import { quotedField } from "./test_support/board_seat_support.ts";
import {
	closeHost,
	closeSeatHosts,
	openSeatHost,
	outcomesOf,
	postsOf,
	type SeatCallHost,
	type SeatCallState,
	stateOf,
	tempStore,
} from "./test_support/seat_call_modules.ts";

afterEach(closeSeatHosts);

const post = (text: string) => ({ action: "post" as const, new_channel_name: text, text });

describe("the call states of a seat", () => {
	it("stores queued, in-flight, and done, and runs one call of a seat at a time", async () => {
		const storeFile = await tempStore();
		const steps: string[] = [];
		const states: Record<string, SeatCallState | undefined> = {};
		let host: SeatCallHost | undefined;
		host = await openSeatHost(storeFile, {
			at: async (point, requestId) => {
				steps.push(`${requestId} ${point}`);
				states[`${requestId} ${point}`] = await stateOf(host!, requestId);
				if (requestId === "a" && point === "before-commit") {
					await new Promise((resolve) => setTimeout(resolve, 300));
					states["b while a runs"] = await stateOf(host!, "b");
				}
			},
		});
		const results = await Promise.all([host.callBoard("alpha", "a", post("one")), host.callBoard("alpha", "b", post("two"))]);
		expect(results.map((result) => result.ok)).toEqual([true, true]);
		expect(states).toEqual({
			"a queued": "queued",
			"a before-commit": "in-flight",
			"a after-commit": "in-flight",
			"b queued": "queued",
			"b while a runs": "queued",
			"b before-commit": "in-flight",
			"b after-commit": "in-flight",
		});
		expect(steps.filter((step) => !step.endsWith(" queued"))).toEqual(["a before-commit", "a after-commit", "b before-commit", "b after-commit"]);
		expect([await stateOf(host, "a"), await stateOf(host, "b")]).toEqual(["done", "done"]);
	}, 30_000);

	it("never runs a call that waits past its budget, and gives it no pending outcome", async () => {
		const storeFile = await tempStore();
		const gate = Promise.withResolvers<void>();
		const ran: string[] = [];
		const host = await openSeatHost(storeFile, {
			budgetMs: 1000,
			at: (point, requestId) => {
				if (point !== "before-commit") return;
				ran.push(requestId);
				if (requestId === "slow") return gate.promise;
			},
		});
		try {
			const slow = host.callBoard("alpha", "slow", post("slow"));
			const late = await host.callBoard("alpha", "late", post("late"));
			expect(late.ok, "the queued call must not run past its budget").toBe(false);
			expect(late.ok ? "" : late.reason).toContain("outcome unknown");
			expect(await stateOf(host, "late")).toBe("unknown");
			const slowResult = await slow;
			expect(slowResult.ok ? "" : slowResult.reason).toContain("outcome unknown");
		} finally {
			gate.resolve();
		}
		// The next call waits behind the slow turn, so both turns are over when it returns.
		expect((await host.callBoard("alpha", "next", post("next"))).ok).toBe(true);
		expect(ran).toEqual(["slow", "next"]);
		expect([await postsOf(host, "slow"), await postsOf(host, "late"), await postsOf(host, "next")]).toEqual([1, 0, 1]);
		expect(await stateOf(host, "slow"), "the slow turn ends and its result is saved").toBe("done");
		await closeHost(host);

		const restarted = await openSeatHost(storeFile);
		expect(await stateOf(restarted, "late")).toBe("unknown");
		expect(await postsOf(restarted, "late")).toBe(0);
		expect(await outcomesOf(restarted)).toEqual([]);
	}, 30_000);

	it("stores and bounds the first call with its own target_agent behind a held call", async () => {
		const gate = Promise.withResolvers<void>();
		const holding = Promise.withResolvers<void>();
		const host = await openSeatHost(await tempStore(), {
			budgetMs: 1000,
			at: (point, requestId) => {
				if (point !== "before-commit" || requestId !== "held") return;
				holding.resolve();
				return gate.promise;
			},
		});
		try {
			const address = quotedField(await host.callBoard("alpha", "help", { action: "help" }), "agent_name");
			const held = host.callBoard("alpha", "held", post("held"));
			await holding.promise;
			const subscribe = host.callBoard("alpha", "sub", { action: "subscribe", channel_name: "held", target_agent: address });
			const answer = await Promise.race([subscribe, new Promise<undefined>((resolve) => setTimeout(resolve, 5000))]);
			expect(answer, "the call must answer within its budget").toMatchObject({ ok: false, reason: expect.stringContaining("outcome unknown") });
			expect(await stateOf(host, "sub")).toBe("unknown");
			await held;
		} finally {
			gate.resolve();
		}
	}, 30_000);
});
