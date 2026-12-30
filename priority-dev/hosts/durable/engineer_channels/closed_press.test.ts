import { describe, expect, it } from "vitest";
import { closedRecords, recordsOf } from "../test_support/closed_item_modules.ts";
import { ASKED_TEXT, askedSteer, NOW, openWithItem, press, settle, stopLead } from "../test_support/engineer_press_scene.ts";
import { STEERABLE_READ_OUTPUT } from "../test_support/oversight_modules.ts";
import { CHILD_ID, CONTINUE_TEXT } from "../test_support/steer_gate_modules.ts";
import type { SeenStop } from "../test_support/steering_model.ts";
import { waitUntil } from "../test_support/transcript_reader.ts";

// Slice 21: the press on a gate item keeps one record, with the reason of the engineer and the time of the host.

const reasons = async (store: string) => (await closedRecords(store)).map((record) => [record.reason, record.by]);

const otherAskedSteer = (stop: SeenStop) => ({ name: "steer_team_lead" as const, args: { childId: stop.childId, text: `${CONTINUE_TEXT} Also run the type check.` } });

async function openTwo() {
	const o = await openWithItem(askedSteer, STEERABLE_READ_OUTPUT, otherAskedSteer);
	await o.lookAgain();
	const items = await waitUntil(
		async () => o.report().attention as { actionHash: string }[],
		(found) => found.length === 2,
	);
	expect(items, "two open items of one lead").toHaveLength(2);
	return { o, items };
}

describe("the record of a press on a gate item", () => {
	it.each([
		["allow", "allowed"],
		["deny", "denied"],
	] as const)("%s keeps the item as %s by the engineer at the time of the host", async (decision, reason) => {
		const o = await openWithItem();
		await press(o.host, o.item.actionHash, decision);
		expect(o.report().attention).toEqual([]);
		const [record, ...more] = await closedRecords(o.storeFile);
		expect(more).toEqual([]);
		expect(record).toMatchObject({ reason, by: "engineer", closedAt: NOW, item: { actionHash: o.item.actionHash, childId: CHILD_ID, number: o.item.number, text: ASKED_TEXT } });
		expect(typeof record!.answer).toBe("string");
	});

	it("does not change at a second press with another decision", async () => {
		const o = await openWithItem();
		await press(o.host, o.item.actionHash, "allow");
		const first = await closedRecords(o.storeFile);
		expect(await press(o.host, o.item.actionHash, "deny")).toBe("unknown");
		expect(await closedRecords(o.storeFile)).toEqual(first);
		expect(await reasons(o.storeFile)).toEqual([["allowed", "engineer"]]);
	});

	it("is one record for an Allow and a Deny at once, with the reason of the press that took effect", async () => {
		const o = await openWithItem();
		const [allowed, denied] = await Promise.all([press(o.host, o.item.actionHash, "allow"), press(o.host, o.item.actionHash, "deny")]);
		const winner = allowed === "sent" ? "allowed" : "denied";
		expect([allowed, denied]).toContain(winner === "allowed" ? "sent" : "denied");
		expect(await reasons(o.storeFile)).toEqual([[winner, "engineer"]]);
	});

	it("is not written while the Allow fails, and is written once when a later press sends", async () => {
		const o = await openWithItem();
		const lead = stopLead(o);
		lead.restartFails = true;
		expect(await press(o.host, o.item.actionHash, "allow")).toBe("error");
		expect(await closedRecords(o.storeFile)).toEqual([]);
		lead.restartFails = false;
		lead.refusesSteers = true;
		expect(await press(o.host, o.item.actionHash, "allow")).toBe("error");
		expect(await closedRecords(o.storeFile)).toEqual([]);
		lead.refusesSteers = false;
		expect(await press(o.host, o.item.actionHash, "allow")).toBe("sent");
		expect(await reasons(o.storeFile)).toEqual([["allowed", "engineer"]]);
	});

	it("is only for the pressed item of two", async () => {
		const { o, items } = await openTwo();
		await press(o.host, items[1]!.actionHash, "deny");
		await settle(200);
		expect((await closedRecords(o.storeFile)).map((record) => record.item.actionHash)).toEqual([items[1]!.actionHash]);
		expect((o.report().attention as { actionHash: string }[]).map((item) => item.actionHash)).toEqual([items[0]!.actionHash]);
	});

	it("says allowed for both items of one lead that are pressed together: no send of one overtakes the other", async () => {
		const { o, items } = await openTwo();
		const lead = stopLead(o);
		const release = lead.holdRestarts();
		const presses = items.map((item) => press(o.host, item.actionHash, "allow"));
		await settle(300);
		release();
		expect(await Promise.all(presses)).toEqual(["sent", "sent"]);
		for (const item of items) {
			expect((await recordsOf(o.storeFile, item.actionHash)).map((record) => [record.reason, record.by])).toEqual([["allowed", "engineer"]]);
		}
	});
});
