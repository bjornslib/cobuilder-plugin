import { describe, expect, it, onTestFinished } from "vitest";
import { LEADS, startSteerHost } from "../board_wake/steer_scene.ts";
import { testClock } from "../board_wake/wake_host.ts";
import { storeFile } from "../board_wake/wake_scene.ts";
import { exportOf } from "../test_support/host_modules.ts";

// Slice 30 of priority-dev-board, E8: the runner learns which team lead raised each blocker thread from the store of the run, which the host still
// holds open. Real Durable and real Board.

/** The pinned seam of scenario_run/scenario_blockers.ts: the team lead id by blocker thread id. It reads the store, and writes nothing. */
type BlockerRaisersOf = (storeFile: string) => Promise<Record<string, string>>;

const load = () => exportOf<BlockerRaisersOf>("../scenario_run/scenario_blockers.ts", "blockerRaisersOf");
const [A, B] = LEADS;

async function open() {
	const store = storeFile();
	const host = await startSteerHost(store, testClock());
	onTestFinished(() => host.close());
	return { ...host, store };
}

describe("blockerRaisersOf", () => {
	it("gives the raiser of each blocker thread, and nothing for a plain post in that channel", { timeout: 90_000 }, async () => {
		const blockerRaisersOf = await load();
		const h = await open();
		expect(await blockerRaisersOf(h.store)).toEqual({});
		for (const childId of [A, B]) await h.call(childId, { action: "raise_blocker", problem: "p", tried: "t", need: "n" });
		await h.call(A, { action: "post", channel_name: "blockers", text: "a plain post" });
		const raisers = await blockerRaisersOf(h.store);
		expect(Object.values(raisers).sort()).toEqual([A, B].sort());
		expect(Object.keys(raisers)).toHaveLength(2);
	});
});
