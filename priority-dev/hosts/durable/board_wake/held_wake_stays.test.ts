import { setTimeout as pause } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import { pressItem } from "../engineer_channels/engineer_press.ts";
import { answerTo, expectHeldSteers, expectOpen, holdPost, openWaiting, settle, steerReaches, type Waiting } from "./held_item_scene.ts";
import { LEADS } from "./steer_scene.ts";
import { NEEDS_HUMAN, NOT_WAITING } from "./waiting_scene.ts";

// A held board wake of a lead stays open unless a later steer reached that lead AND the lead stopped again after it.

const TIMEOUT = 90_000;
const [, B] = LEADS;

/** A host where lead B waits on the engineer with one held item. `reads` counts the reads of a stop that started. */
async function openHeld() {
	const reads = { started: 0 };
	const h = await openWaiting({ reading: () => void reads.started++ });
	await h.stop(B, NEEDS_HUMAN);
	const [hash] = await holdPost(h, "peer post");
	return { ...h, hash: hash!, reads };
}

/** A stop of lead B whose read hangs, when the read is in progress. */
async function hangingStop(h: Awaited<ReturnType<typeof openHeld>>) {
	const before = h.reads.started;
	const stopped = h.stop(B, "hang");
	for (let i = 0; i < 100 && h.reads.started === before; i++) await pause(20);
	return { done: stopped };
}

async function expectStays(h: Waiting, open: string[], what: string) {
	await expectOpen(h, open, what);
	await expectHeldSteers(h, open);
}

describe("a held wake with no steer and stop after it", () => {
	it("stays while the lead has not stopped since the steer", { timeout: TIMEOUT }, async () => {
		const h = await openHeld();
		await steerReaches(h, B);
		h.clock.advance(3_600_000);
		await expectStays(h, [h.hash], "an hour after the steer");
	});

	it("stays when the steer reaches the lead during the read of a stop, until the next stop", { timeout: TIMEOUT }, async () => {
		const h = await openHeld();
		const stop = await hangingStop(h);
		await steerReaches(h, B);
		await h.release(B, NEEDS_HUMAN);
		await stop.done;
		await expectStays(h, [h.hash], "after the read of the stop before the steer");
		await h.stop(B, NEEDS_HUMAN);
		await expectOpen(h, [], "after the next stop");
	});

	it.each(["refused", "fails"] as const)("stays when the steer of the orchestrator is %s", { timeout: TIMEOUT }, async (answer) => {
		const h = await openHeld();
		h.route.answer = answer;
		await h.orchestratorSteer(answerTo(B));
		expect(h.steers, "the steer got to the route").toEqual([{ childId: B, text: answerTo(B).text }]);
		await h.stop(B, NEEDS_HUMAN);
		await expectStays(h, [h.hash], "after the stop");
	});

	it.each(["refused", "fails"] as const)("stays, with the pressed item, when the send of a press is %s", { timeout: TIMEOUT }, async (answer) => {
		const h = await openHeld();
		const [second] = await holdPost(h, "second peer post");
		h.route.answer = answer;
		expect(await pressItem(h.oversight, h.hash, "allow")).toBe("error");
		await h.stop(B, NEEDS_HUMAN);
		await expectStays(h, [h.hash, second!], "after the stop");
	});

	it("stays when the lead stops again with no later steer, also after a Deny press on another item", { timeout: TIMEOUT }, async () => {
		const h = await openHeld();
		const [second] = await holdPost(h, "second peer post");
		expect(await pressItem(h.oversight, second!, "deny")).toBe("denied");
		await h.stop(B, NEEDS_HUMAN);
		await h.stop(B, NOT_WAITING);
		await expectStays(h, [h.hash], "after two stops");
	});
});

describe("a held wake that was raised after the steer", () => {
	it("stays when the lead had stopped after the steer, also at a later stop", { timeout: TIMEOUT }, async () => {
		const h = await openHeld();
		await steerReaches(h, B);
		await h.stop(B, NEEDS_HUMAN);
		const [later] = await holdPost(h, "after the new stop");
		await expectStays(h, [later!], "of the new post");
		await h.stop(B, NEEDS_HUMAN);
		await expectStays(h, [later!], "after a stop with no later steer");
		await steerReaches(h, B, "Use the newest entry.");
		await h.stop(B, NEEDS_HUMAN);
		await expectOpen(h, [], "after its own steer and stop");
	});

	it("stays when it waited for the read of the stop that closes the older item", { timeout: TIMEOUT }, async () => {
		const h = await openHeld();
		await steerReaches(h, B);
		const stop = await hangingStop(h);
		await h.call(LEADS[0], { action: "post", new_channel_name: "findings", text: "during the read", agents_to_notify: [h.addresses[B]!] });
		await settle(h);
		const newItems = async () => (await h.items()).map((item) => item.actionHash).filter((hash) => hash !== h.hash);
		expect(await newItems(), "the post waits for the read").toEqual([]);
		await h.release(B, NEEDS_HUMAN);
		await stop.done;
		await settle(h);
		for (let i = 0; i < 50 && (await newItems()).length === 0; i++) await pause(20);
		const [later] = await newItems();
		expect(later, "the item of the post of the read").toBeDefined();
		await expectStays(h, [later!], "after the read");
		await expectHeldSteers(h, [], [h.hash]);
	});

	it("stays when the steer came before the stop that made the lead wait", { timeout: TIMEOUT }, async () => {
		const h = await openWaiting();
		await h.stop(B, NOT_WAITING);
		await steerReaches(h, B);
		await h.stop(B, NEEDS_HUMAN);
		const [hash] = await holdPost(h, "after the stop");
		await h.stop(B, NEEDS_HUMAN);
		await expectStays(h, [hash!], "after a stop with no later steer");
	});
});
