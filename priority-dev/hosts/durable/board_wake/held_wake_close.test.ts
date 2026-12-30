import { describe, expect, it } from "vitest";
import { pressItem } from "../engineer_channels/engineer_press.ts";
import { textsOf } from "../test_support/transcript_reader.ts";
import { answerTo, expectHeldSteers, expectOpen, holdPost, openWaiting, settle, steerReaches } from "./held_item_scene.ts";
import { LEADS } from "./steer_scene.ts";
import { NEEDS_HUMAN, NOT_WAITING, type Read } from "./waiting_scene.ts";
import { START, testClock } from "./wake_host.ts";
import { corePolicyData, editByHand } from "../test_support/policy_source_modules.ts";

// A held board wake of a lead closes with no press once a later steer reached that lead, and the lead stopped again after it.

/** The verdict of the rule `orchestrator-reply` in the policy file of the store. */
function setReplyRule(store: string, verdict: "ALLOW" | "ASK"): void {
	const core = corePolicyData();
	editByHand(`${store}.policy.json`, { ...core, rules: core.rules.map((rule) => (rule.id === "orchestrator-reply" ? { ...rule, verdict } : rule)) });
}

const TIMEOUT = 90_000;
const [A, B, C] = LEADS;

/** A host where lead B waits on the engineer with one held item. */
async function openHeld() {
	const h = await openWaiting();
	await h.stop(B, NEEDS_HUMAN);
	const [hash] = await holdPost(h, "peer post");
	return { ...h, hash: hash! };
}

const LATER_STOPS: [string, Read][] = [
	["that waits on the engineer", NEEDS_HUMAN],
	["that does not wait", NOT_WAITING],
	["whose read fails", "fail"],
];

describe("a held wake after a steer reached the lead and the lead stopped again", () => {
	it.each(LATER_STOPS)("closes each held item of the lead at a stop %s, and sends nothing", { timeout: TIMEOUT }, async (_name, read) => {
		const h = await openHeld();
		const [second] = await holdPost(h, "second peer post");
		await steerReaches(h, B);
		await h.stop(B, read);
		await expectOpen(h, [], "after the stop");
		await expectHeldSteers(h, [], [h.hash, second!]);
		h.clock.advance(3_600_000);
		await settle(h);
		expect(h.steers).toEqual([{ childId: B, text: answerTo(B).text }]);
	});

	it("closes the other item of the lead after a press of the engineer on one item", { timeout: TIMEOUT }, async () => {
		const h = await openHeld();
		const [second] = await holdPost(h, "second peer post");
		expect(await pressItem(h.oversight, h.hash, "allow")).toBe("sent");
		await expectOpen(h, [second!], "after the press, before a stop");
		await h.stop(B, NEEDS_HUMAN);
		await expectOpen(h, [], "after the stop");
		await expectHeldSteers(h, [], [second!]);
		expect(h.steers, "only the line of the pressed item").toEqual([{ childId: B, text: expect.stringMatching(/^Read board thread \S+$/) }]);
	});

	it("gives unknown to a later press on the closed item, and sends and tells nothing", { timeout: TIMEOUT }, async () => {
		const h = await openHeld();
		await steerReaches(h, B);
		await h.stop(B, NEEDS_HUMAN);
		await expectOpen(h, [], "after the stop");
		const inputs = () => textsOf(h.oversight.harness, h.oversight.orchestratorId, "user");
		const before = await inputs();
		expect(await pressItem(h.oversight, h.hash, "allow")).toBe("unknown");
		expect(await pressItem(h.oversight, h.hash, "deny")).toBe("unknown");
		await settle(h);
		expect(h.steers).toEqual([{ childId: B, text: answerTo(B).text }]);
		expect(await inputs()).toEqual(before);
	});

	it("closes when the host restarts between the steer and the stop", { timeout: TIMEOUT }, async () => {
		const h = await openHeld();
		await steerReaches(h, B);
		await h.close();
		const next = await openWaiting({}, h.store, testClock(START + 60_000));
		await expectOpen(next, [h.hash], "after the restart, before a stop");
		await next.stop(B, NEEDS_HUMAN);
		await expectOpen(next, [], "after the stop");
		await expectHeldSteers(next, [], [h.hash]);
		expect(next.steers).toEqual([]);
	});
});

describe("what a close leaves open", () => {
	it("leaves the held items of other leads", { timeout: TIMEOUT }, async () => {
		const h = await openWaiting();
		await h.stop(A, NEEDS_HUMAN);
		await h.stop(B, NEEDS_HUMAN);
		const [ofA, ofB] = await holdPost(h, "to both", [A, B], C);
		await steerReaches(h, B);
		// A stop of the lead that got no steer, and then the stop of the lead that got one.
		await h.stop(A, NEEDS_HUMAN);
		await expectOpen(h, [ofA!, ofB!], "after the stop of the lead with no steer");
		await h.stop(B, NEEDS_HUMAN);
		await expectOpen(h, [ofA!], "after the stop of the lead with the steer");
		await expectHeldSteers(h, [ofA!], [ofB!]);
		expect(await pressItem(h.oversight, ofA!, "allow")).toBe("sent");
	});

	// openrig-borrowings slice 21: a steer that reaches the lead also overtakes its gate item, at once. The held wake still waits for the stop.
	it("closes a gate item of the lead at the steer, and the held wake at the stop", { timeout: TIMEOUT }, async () => {
		const h = await openHeld();
		// With the rule orchestrator-reply at ASK the gate holds a steer, so it opens an item of lead B and reaches nobody.
		setReplyRule(h.store, "ASK");
		await h.orchestratorSteer(answerTo(B, "Use the other store."));
		await settle(h);
		setReplyRule(h.store, "ALLOW");
		const blocked = (await h.items()).map((item) => item.actionHash).filter((hash) => hash !== h.hash);
		expect(blocked, "the item of the blocked steer").toHaveLength(1);
		await steerReaches(h, B);
		await expectOpen(h, [h.hash], "after the steer");
		await h.stop(B, NEEDS_HUMAN);
		await expectOpen(h, [], "after the stop");
		await expectHeldSteers(h, [], [h.hash]);
	});
});
