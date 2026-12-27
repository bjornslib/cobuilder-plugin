import { describe, expect, it } from "vitest";
import { type PressDecision, pressItem } from "../engineer_channels/engineer_press.ts";
import { findHeldSteer } from "../waiting_lead/held_steer.ts";
import { openHeldItem } from "./held_item_scene.ts";
import { LEADS } from "./steer_scene.ts";

// Slice 36 of priority-dev-board: an Allow press on a held board steer for a team lead with no process starts that lead again, then sends.

const TIMEOUT = 90_000;
const [, B] = LEADS;

/** The held item of lead B, and then lead B loses its process. */
async function openStopped() {
	const h = await openHeldItem();
	h.route.stopped.add(B);
	/** The outcome of one press. A press that throws gives "threw: <message>", so a failing test shows the cause. */
	const press = (decision: PressDecision): Promise<string> => pressItem(h.oversight, h.hash, decision).catch((error: Error) => `threw: ${error.message}`);
	return { ...h, press };
}

const fixedLine = { childId: B, text: expect.stringMatching(/^Read board thread \S+$/) };

describe("a press on the held board steer of a stopped lead", () => {
	it("Allow starts the lead once and sends the fixed line once; a second press gives unknown", { timeout: TIMEOUT }, async () => {
		const h = await openStopped();
		expect(await h.press("allow")).toBe("sent");
		expect(await h.press("allow")).toBe("unknown");
		expect(h.route.restarts).toEqual([B]);
		expect(h.steers).toEqual([fixedLine]);
		expect(await h.items()).toEqual([]);
	});

	it("gives error when the restart fails: the item and the held steer stay, and a retry sends", { timeout: TIMEOUT }, async () => {
		const h = await openStopped();
		h.route.restartFails = true;
		expect(await h.press("allow")).toBe("error");
		expect(h.steers).toEqual([]);
		expect((await h.items()).map((item) => item.actionHash)).toEqual([h.hash]);
		expect(await findHeldSteer(h.oversight.harness, h.hash)).toBeDefined();
		expect(await h.told()).toEqual([]);

		h.route.restartFails = false;
		expect(await h.press("allow")).toBe("sent");
		expect(h.steers).toEqual([fixedLine]);
		expect(await h.items()).toEqual([]);
	});

	it("Deny starts nothing and sends nothing", { timeout: TIMEOUT }, async () => {
		const h = await openStopped();
		expect(await h.press("deny")).toBe("denied");
		expect(h.route.restarts).toEqual([]);
		expect(h.steers).toEqual([]);
	});
});
