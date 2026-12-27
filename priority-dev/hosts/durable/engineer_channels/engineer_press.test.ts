import { describe, expect, it } from "vitest";
import { authorizationRecordsOf } from "../test_support/authorization_records.ts";
import { loadPressItem, PRESS_RULE_ID, pressRequestId } from "../test_support/engineer_press_modules.ts";
import { ASKED_TEXT, NOW, type Opened, openWithItem, otherInputs, settle } from "../test_support/engineer_press_scene.ts";
import { loadAdmitHostInput } from "../test_support/host_modules.ts";
import { READ_OUTPUT } from "../test_support/process_port.ts";
import { CHILD_ID, messageLine, sessionTextAt, TEAM_LEAD_FILE } from "../test_support/steer_gate_modules.ts";
import type { PlannedCall, SeenStop } from "../test_support/steering_model.ts";
import { waitUntil } from "../test_support/transcript_reader.ts";

// Slice 16, attempt 2: the press of the engineer on an attention item. The live run showed an item that the page could only answer, so nothing
// ever reached the team lead. Each test lets the steer gate open one item in the offline scene, and presses it.

/** The steer of the live finding: a reply of the orchestrator that the gate denies. */
const RELAYED_TEXT = "Use pytest. Write the test file first.";

/**
 * A relayed answer that the gate denies. Since 2026-12-15 (ADR-0054) a reply on a stop that needs the engineer passes by orchestrator-reply,
 * so the scene keeps a DENY with a reply that names an older Reading (stale-reading).
 */
const relayedSteer = (stop: SeenStop): PlannedCall => ({
	name: "steer_team_lead",
	args: { childId: stop.childId, text: RELAYED_TEXT, followsD1: false, readingHash: `${stop.readingHash}-older` },
});

/** True when the orchestrator already holds the input of `requestId`: a probe with that request id admits nothing. */
async function requestIdTaken(o: Opened, requestId: string): Promise<boolean> {
	const admitHostInput = await loadAdmitHostInput();
	const probe = `probe input ${requestId}`;
	await admitHostInput(o.host.harness, o.host.orchestratorId, probe, requestId);
	await settle(150);
	return !(await otherInputs(o)).includes(probe);
}

describe("pressItem allow", () => {
	it("sends the steer text of the item to its team lead once, and gives sent", async () => {
		const o = await openWithItem();
		const pressItem = await loadPressItem();
		expect(await pressItem(o.host, o.item.actionHash, "allow")).toBe("sent");
		expect(o.fake.steered.map(({ childId, text }) => ({ childId, text }))).toEqual([{ childId: CHILD_ID, text: ASKED_TEXT }]);
	});

	it("writes an authorization record that names the press, the action hash, and the Reading of the item, and sets sentAt", async () => {
		const o = await openWithItem();
		const pressItem = await loadPressItem();
		await pressItem(o.host, o.item.actionHash, "allow");
		expect(authorizationRecordsOf(o.storeFile)).toEqual([
			expect.objectContaining({ childId: CHILD_ID, ruleId: PRESS_RULE_ID, actionHash: o.item.actionHash, readingHash: o.item.readingHash, followsD1: false, sentAt: NOW }),
		]);
	});

	it("closes the item", async () => {
		const o = await openWithItem();
		const pressItem = await loadPressItem();
		await pressItem(o.host, o.item.actionHash, "allow");
		expect(o.report().attention).toEqual([]);
	});

	it("admits one host input that names the item number, under the request id press:<actionHash>:allow", async () => {
		const o = await openWithItem();
		const pressItem = await loadPressItem();
		const before = (await otherInputs(o)).length;
		await pressItem(o.host, o.item.actionHash, "allow");
		const inputs = await waitUntil(
			() => otherInputs(o),
			(found) => found.length > before,
		);
		expect(inputs.slice(before)).toEqual([expect.stringContaining(`#${o.item.number}`)]);
		expect(await requestIdTaken(o, pressRequestId(o.item.actionHash, "allow"))).toBe(true);
	});

	it("lets the engineer allow a steer that the gate denied (the live finding), and the route gets it exactly once", async () => {
		const o = await openWithItem(relayedSteer, READ_OUTPUT);
		expect(o.item.verdict).toBe("DENY");
		expect(o.fake.steered).toEqual([]);
		const pressItem = await loadPressItem();
		expect(await pressItem(o.host, o.item.actionHash, "allow")).toBe("sent");
		await settle(200);
		expect(o.fake.steered.map(({ childId, text }) => ({ childId, text }))).toEqual([{ childId: CHILD_ID, text: RELAYED_TEXT }]);
		expect(o.report().attention).toEqual([]);
	});

	it("sends no second steer for a repeat press", async () => {
		const o = await openWithItem();
		const pressItem = await loadPressItem();
		await pressItem(o.host, o.item.actionHash, "allow");
		const again = await pressItem(o.host, o.item.actionHash, "allow");
		expect(again).not.toBe("sent");
		await settle(200);
		expect(o.fake.steered).toHaveLength(1);
	});

	it("gives stale, sends nothing, and keeps the item open when a newer Reading of the team lead arrived", async () => {
		const o = await openWithItem();
		o.files[TEAM_LEAD_FILE] = sessionTextAt([messageLine("m5", "m4", "assistant", [{ type: "text", text: "The marks now sit in the session store." }])]);
		o.output.leaf_id = "m5";
		await o.fake.stop("m5");
		const pressItem = await loadPressItem();
		expect(await pressItem(o.host, o.item.actionHash, "allow")).toBe("stale");
		expect(o.fake.steered).toEqual([]);
		expect(o.report().attention).toEqual([expect.objectContaining({ actionHash: o.item.actionHash })]);
	});
});

describe("pressItem deny", () => {
	it("sends nothing to the team lead, writes no authorization record, closes the item, and gives denied", async () => {
		const o = await openWithItem();
		const pressItem = await loadPressItem();
		expect(await pressItem(o.host, o.item.actionHash, "deny")).toBe("denied");
		await settle(200);
		expect(o.fake.steered).toEqual([]);
		expect(authorizationRecordsOf(o.storeFile)).toEqual([]);
		expect(o.report().attention).toEqual([]);
	});

	it("admits one host input that names the item number, under the request id press:<actionHash>:deny", async () => {
		const o = await openWithItem();
		const pressItem = await loadPressItem();
		const before = (await otherInputs(o)).length;
		await pressItem(o.host, o.item.actionHash, "deny");
		const inputs = await waitUntil(
			() => otherInputs(o),
			(found) => found.length > before,
		);
		expect(inputs.slice(before)).toEqual([expect.stringContaining(`#${o.item.number}`)]);
		expect(await requestIdTaken(o, pressRequestId(o.item.actionHash, "deny"))).toBe(true);
	});

	it("leaves nothing to allow afterwards: a later Allow sends nothing", async () => {
		const o = await openWithItem();
		const pressItem = await loadPressItem();
		await pressItem(o.host, o.item.actionHash, "deny");
		expect(await pressItem(o.host, o.item.actionHash, "allow")).toBe("unknown");
		await settle(200);
		expect(o.fake.steered).toEqual([]);
	});
});

describe("pressItem on an unknown item", () => {
	it("sends nothing, admits nothing, keeps the open item, and gives unknown", async () => {
		const o = await openWithItem();
		const pressItem = await loadPressItem();
		const before = await otherInputs(o);
		expect(await pressItem(o.host, "action-hash-of-no-item", "allow")).toBe("unknown");
		expect(await pressItem(o.host, "action-hash-of-no-item", "deny")).toBe("unknown");
		await settle(300);
		expect(o.fake.steered).toEqual([]);
		expect(await otherInputs(o)).toEqual(before);
		expect(o.report().attention).toHaveLength(1);
	});
});
