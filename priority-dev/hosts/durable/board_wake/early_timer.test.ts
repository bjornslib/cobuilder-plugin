import { describe, expect, it } from "vitest";
import { testClock } from "./wake_host.ts";
import { expectInputs, LEAD_A, openHost, post, stillInputs, storeFile } from "./wake_scene.ts";

/** A clock whose first timer fires 1 ms before its time, as a Node timer can. */
function earlyClock() {
	const clock = testClock();
	let early = 1;
	return {
		...clock,
		setTimer: (run: () => unknown, ms: number) => {
			const cancel = clock.setTimer(run, ms - early);
			early = 0;
			return cancel;
		},
	};
}

describe("a join-window timer that fires early", () => {
	it("still wakes the orchestrator once, when the window ends", { timeout: 90_000 }, async () => {
		const h = await openHost(storeFile(), earlyClock());
		await post(h, LEAD_A, "named");
		h.clock.advance(4999);
		await stillInputs(h, 0, "before the window ends");
		h.clock.advance(1);
		await expectInputs(h, 1, "at the end of the window");
	});
});
