import { describe, expect, it } from "vitest";
import { ASKED_TEXT, askedSteer, openWithItem, otherInputs, press, settle, stopLead } from "../test_support/engineer_press_scene.ts";
import { STEERABLE_READ_OUTPUT } from "../test_support/oversight_modules.ts";
import { CHILD_ID, CONTINUE_TEXT, messageLine, sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import type { SeenStop } from "../test_support/steering_model.ts";
import { waitUntil } from "../test_support/transcript_reader.ts";

// Slice 36 of priority-dev-board: an Allow press for a team lead with no process starts that lead again, then sends.

const RESTART = `restart ${CHILD_ID}`;
const STEER = `steer ${CHILD_ID}`;

/** A second edited continue step of the same stop: its own attention item. */
const otherAskedSteer = (stop: SeenStop) => ({ name: "steer_team_lead" as const, args: { childId: stop.childId, text: `${CONTINUE_TEXT} Also run the type check.` } });

const restartCall = (stop: SeenStop) => ({ name: "restart_team_lead" as const, args: { childId: stop.childId } });

describe("Allow on the item of a stopped team lead", () => {
	it("starts the lead again, then sends the steer, and gives sent", async () => {
		const o = await openWithItem();
		const lead = stopLead(o);
		expect(await press(o.host, o.item.actionHash, "allow")).toBe("sent");
		expect(lead.calls).toEqual([RESTART, STEER]);
		expect(o.fake.steered.map(({ text }) => text)).toEqual([ASKED_TEXT]);
		expect(o.report().attention).toEqual([]);
	});

	it("does nothing on a second press: it gives unknown, with no new restart and no new steer", async () => {
		const o = await openWithItem();
		const lead = stopLead(o);
		expect(await press(o.host, o.item.actionHash, "allow")).toBe("sent");
		expect(await press(o.host, o.item.actionHash, "allow")).toBe("unknown");
		expect(lead.calls).toEqual([RESTART, STEER]);
	});

	it("starts nothing for a lead that runs", async () => {
		const o = await openWithItem();
		const lead = stopLead(o);
		lead.running = true;
		expect(await press(o.host, o.item.actionHash, "allow")).toBe("sent");
		expect(lead.calls).toEqual([STEER]);
	});

	it("starts the lead and sends also after a newer Reading of the lead arrived", async () => {
		const o = await openWithItem();
		o.files[TEAM_LEAD_FILE] = sessionTextAt([messageLine("m5", "m4", "assistant", [{ type: "text", text: "The marks now sit in the session store." }])]);
		o.output.leaf_id = "m5";
		await o.fake.stop("m5");
		const lead = stopLead(o);
		expect(await press(o.host, o.item.actionHash, "allow")).toBe("sent");
		expect(lead.calls).toEqual([RESTART, STEER]);
		expect(o.report().attention).toEqual([]);
	});

	it("starts nothing when the session file already holds the steer: it gives duplicate", async () => {
		const o = await openWithItem();
		const lead = stopLead(o);
		lead.running = true;
		// The lead takes the message into its session file, and the host does not learn of it.
		const steer = o.fake.route.steer;
		o.fake.route.steer = async (_childId, message) => {
			o.files[TEAM_LEAD_FILE] = sessionTextAt([messageLine("m5", "m4", "user", message)]);
			throw new Error("fake: the link to the lead broke");
		};
		expect(await press(o.host, o.item.actionHash, "allow")).toBe("error");
		o.fake.route.steer = steer;
		lead.running = false;
		expect(await press(o.host, o.item.actionHash, "allow")).toBe("duplicate");
		expect(lead.calls).toEqual([]);
	});

	it("gives error when the restart fails: the item stays, nobody is told, and a later press sends", async () => {
		const o = await openWithItem();
		const lead = stopLead(o);
		lead.restartFails = true;
		const before = await otherInputs(o);
		expect(await press(o.host, o.item.actionHash, "allow")).toBe("error");
		await settle(300);
		expect(lead.calls).toEqual([RESTART]);
		expect(o.report().attention).toEqual([expect.objectContaining({ actionHash: o.item.actionHash })]);
		expect(await otherInputs(o)).toEqual(before);

		lead.restartFails = false;
		expect(await press(o.host, o.item.actionHash, "allow")).toBe("sent");
		expect(o.fake.steered.map(({ text }) => text)).toEqual([ASKED_TEXT]);
		expect(o.report().attention).toEqual([]);
	});

	it("gives error when the restarted lead refuses the steer: the item stays and nobody is told", async () => {
		const o = await openWithItem();
		const lead = stopLead(o);
		lead.refusesSteers = true;
		const before = await otherInputs(o);
		expect(await press(o.host, o.item.actionHash, "allow")).toBe("error");
		await settle(300);
		expect(lead.calls).toEqual([RESTART, STEER]);
		expect(o.report().attention).toEqual([expect.objectContaining({ actionHash: o.item.actionHash })]);
		expect(await otherInputs(o)).toEqual(before);
	});

	it("starts one process for two items of one lead that are pressed together", async () => {
		const o = await openWithItem(askedSteer, STEERABLE_READ_OUTPUT, otherAskedSteer);
		await o.lookAgain();
		const items = await waitUntil(
			async () => o.report().attention as { actionHash: string }[],
			(found) => found.length === 2,
		);
		expect(items, "two open items of one lead").toHaveLength(2);
		const lead = stopLead(o);
		const release = lead.holdRestarts();
		const presses = items.map((item) => press(o.host, item.actionHash, "allow"));
		// No signal shows that the second press waits on the first restart, so give both time to reach it.
		await settle(300);
		release();
		expect(await Promise.all(presses)).toEqual(["sent", "sent"]);
		expect(lead.calls).toEqual([RESTART, STEER, STEER]);
	});

	it("shares the restart of restart_team_lead when the press arrives during it", async () => {
		const o = await openWithItem(askedSteer, STEERABLE_READ_OUTPUT, restartCall);
		const lead = stopLead(o);
		const release = lead.holdRestarts();
		await o.lookAgain();
		await waitUntil(
			async () => lead.calls,
			(calls) => calls.length === 1,
		);
		expect(lead.calls, "restart_team_lead is restarting").toEqual([RESTART]);
		const pressed = press(o.host, o.item.actionHash, "allow");
		await settle(300);
		release();
		expect(await pressed).toBe("sent");
		expect(lead.calls).toEqual([RESTART, STEER]);
	});
});

describe("Deny on the item of a stopped team lead", () => {
	it("starts nothing and sends nothing", async () => {
		const o = await openWithItem();
		const lead = stopLead(o);
		expect(await press(o.host, o.item.actionHash, "deny")).toBe("denied");
		await settle(200);
		expect(lead.calls).toEqual([]);
	});
});
