import { setTimeout as pause } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import { openHeldItem, openWaiting } from "../board_wake/held_item_scene.ts";
import { LEADS } from "../board_wake/steer_scene.ts";
import { pressItem } from "../engineer_channels/engineer_press.ts";
import { callTools } from "../test_support/call_tools.ts";
import { toolCallModels } from "../test_support/tool_call_model.ts";

// openrig-borrowings slice 13: a steer wakes a stopped team lead, and a steer, a press, and restart_team_lead share one restart.

const TIMEOUT = 90_000;
const [, B] = LEADS;
const TEXT = "Use the session store.";

describe("a steer, a press, and restart_team_lead on one stopped lead at the same time", () => {
	it("give one process, and each steer arrives once", { timeout: TIMEOUT }, async () => {
		const h = await openHeldItem();
		await h.close();
		const next = await reopen(h);
		next.route.stopped.add(B);
		const gate = Promise.withResolvers<void>();
		next.route.restartGate = gate.promise;

		const press = pressItem(next.oversight, h.hash, "allow");
		const calls = callTools(next, [
			{ name: "steer_team_lead", args: { childId: B, text: TEXT } },
			{ name: "restart_team_lead", args: { childId: B } },
		]);
		for (let i = 0; i < 250 && next.route.restarts.length === 0; i++) await pause(20);
		// The other two callers arrive while the first restart is held open.
		await pause(500);
		expect(next.steers, "nothing is sent before the lead runs").toEqual([]);
		gate.resolve();

		expect(await press).toBe("sent");
		const results = await calls;
		expect(results.get("steer_team_lead")).toContain("Steer outcome: sent");
		expect(results.get("restart_team_lead")).toMatch(/started again|already runs/);
		expect(next.route.restarts).toEqual([B]);
		expect(next.steers.map((sent) => sent.childId)).toEqual([B, B]);
		expect(next.steers.map((sent) => sent.text).toSorted()).toEqual([expect.stringMatching(/^Read board thread \S+$/), TEXT]);
	});
});

/** The same store, with the orchestrator that can call two tools in one turn. */
function reopen(h: Awaited<ReturnType<typeof openHeldItem>>) {
	return openWaiting({ models: toolCallModels() }, h.store, h.clock);
}
