import { describe, expect, it } from "vitest";
import { pressItem } from "../engineer_channels/engineer_press.ts";
import { testClock } from "../board_wake/wake_host.ts";
import { ROLE_LINE, steerTextOf } from "../test_support/steer_message.ts";
import { B, NAME_OF_B, NEEDS_HUMAN, openWaiting, postsWith, READING_STATES, setReplyRule, steer, type LeadState, type Waiting } from "./by_name_scene.ts";

// openrig-borrowings slice 2: Allow on a held steer sends it, whatever the reading of the lead did before or after the hold.

const TIMEOUT = 90_000;
const TEXT = "Rebase on main, then report.";

/** A steer by name that the gate holds. It answers its one item. */
async function hold(h: Waiting) {
	setReplyRule(h.store, "ASK");
	const before = (await h.posts()).length;
	expect(await steer(h, NAME_OF_B, TEXT)).toContain("Steer outcome: blocked");
	const items = await h.items();
	expect(items).toEqual([expect.objectContaining({ childId: B, text: TEXT })]);
	expect(h.steers).toEqual([]);
	expect(await h.posts(), "a held steer posts nothing").toHaveLength(before);
	return String(items[0]?.actionHash);
}

async function expectAllowedOnce(h: Waiting, actionHash: string) {
	expect(await pressItem(h.oversight, actionHash, "allow")).toBe("sent");
	expect(await pressItem(h.oversight, actionHash, "allow")).toBe("unknown");
	expect(h.steers).toEqual([{ childId: B, text: TEXT }]);
	expect(h.messages).toEqual([expect.stringMatching(ROLE_LINE)]);
	expect(await postsWith(h, TEXT)).toHaveLength(1);
	expect(await h.items()).toEqual([]);
}

const STOPPED_AGAIN: [string, LeadState][] = [
	["a reading that needs the engineer", async (h) => (await h.stop(B, NEEDS_HUMAN), async () => {})],
	["a failed reading", async (h) => (await h.stop(B, "fail"), async () => {})],
];

describe("Allow on a held steer", () => {
	it.each(READING_STATES)("sends it once with %s", { timeout: TIMEOUT }, async (_name, arrange) => {
		const h = await openWaiting();
		const end = await arrange(h);
		await expectAllowedOnce(h, await hold(h));
		await end();
	});

	it.each(STOPPED_AGAIN)("sends it once when the lead stopped again after the hold, with %s", { timeout: TIMEOUT }, async (_name, arrange) => {
		const h = await openWaiting();
		await h.stop(B, NEEDS_HUMAN);
		const held = await hold(h);
		const end = await arrange(h);
		await expectAllowedOnce(h, held);
		await end();
	});

	it("sends it once after a host restart, under the line of the host", { timeout: TIMEOUT }, async () => {
		const first = await openWaiting();
		const held = await hold(first);
		await first.close();
		const next = await openWaiting({}, first.store, testClock(first.clock.now() + 60_000));
		await expectAllowedOnce(next, held);
		expect(next.messages.map(steerTextOf)).toEqual([TEXT]);
	});
});
