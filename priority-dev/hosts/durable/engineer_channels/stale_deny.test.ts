import { describe, expect, it } from "vitest";
import { openBlocked } from "../attention_notification/gate_item_scene.ts";
import { openWaiting, type Waiting } from "../board_wake/held_item_scene.ts";
import { LEADS } from "../board_wake/steer_scene.ts";
import { NEEDS_HUMAN } from "../board_wake/waiting_scene.ts";
import { START, testClock } from "../board_wake/wake_host.ts";
import { recordsOf } from "../test_support/closed_item_modules.ts";
import { pressItem } from "./engineer_press.ts";

// A Deny of a gate item records `overtaken` when the lead stopped again since the item opened, also while that stop is unread and after a
// restart. With no newer stop it records `denied`.

const TIMEOUT = 90_000;
const [, B] = LEADS;

async function denied(h: Waiting, hash: string) {
	expect(await pressItem(h.oversight, hash, "deny")).toBe("denied");
	return (await recordsOf(h.store, hash)).map((record) => [record.reason, record.by]);
}

/** The host of `h` closes, and a later one opens the same store. */
async function restarted(h: Waiting): Promise<Waiting> {
	await h.close();
	return openWaiting({}, h.store, testClock(START + 60_000));
}

const NEWER = { "that is read": NEEDS_HUMAN, "whose read still runs": "hang", "whose read failed": "fail" } as const;

describe("a Deny of a gate item", () => {
	for (const [name, read] of Object.entries(NEWER)) {
		it(`is overtaken after a newer stop ${name}`, { timeout: TIMEOUT }, async () => {
			const h = await openBlocked();
			await h.stop(B, read);
			expect(await denied(h, h.hash)).toEqual([["overtaken", "engineer"]]);
			if (read === "hang") await h.release(B, NEEDS_HUMAN);
		});

		it(`is overtaken after a restart and a newer stop ${name}`, { timeout: TIMEOUT }, async () => {
			const h = await openBlocked();
			const next = await restarted(h);
			await next.stop(B, read);
			expect(await denied(next, h.hash)).toEqual([["overtaken", "engineer"]]);
			if (read === "hang") await next.release(B, NEEDS_HUMAN);
		});
	}

	it.each(["in the same run", "after a restart"])("is denied with no newer stop, %s", { timeout: TIMEOUT }, async (when) => {
		const h = await openBlocked();
		const host = when === "after a restart" ? await restarted(h) : h;
		expect(await denied(host, h.hash)).toEqual([["denied", "engineer"]]);
	});
});
