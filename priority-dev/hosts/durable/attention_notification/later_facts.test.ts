import { describe, expect, it } from "vitest";
import { answerTo, expectOpen, holdPost, openWaiting, settle, steerReaches, type Waiting } from "../board_wake/held_item_scene.ts";
import { LEADS } from "../board_wake/steer_scene.ts";
import { NEEDS_HUMAN, NOT_WAITING } from "../board_wake/waiting_scene.ts";
import { START, testClock } from "../board_wake/wake_host.ts";
import { pressItem } from "../engineer_channels/engineer_press.ts";
import { closedRecords, recordsOf } from "../test_support/closed_item_modules.ts";
import { corePolicyData, editByHand } from "../test_support/policy_source_modules.ts";

// Slice 21: a fact of the host closes an item with a record. A steer of the orchestrator that reaches a team lead overtakes its gate items. A held
// board steer is overtaken at the first stop after a steer reached the lead.

const TIMEOUT = 90_000;
const [A, B] = LEADS;
const BLOCKED = "Use the other store.";

/** The verdict of the rule `orchestrator-reply` in the policy file of the store. */
function setReplyRule(store: string, verdict: "ALLOW" | "ASK"): void {
	const core = corePolicyData();
	editByHand(`${store}.policy.json`, { ...core, rules: core.rules.map((rule) => (rule.id === "orchestrator-reply" ? { ...rule, verdict } : rule)) });
}

/** A blocked steer to lead B: a gate item. The rule is ALLOW again after it. */
async function blockedItem(h: Waiting): Promise<string> {
	const before = new Set((await h.items()).map((item) => item.actionHash));
	setReplyRule(h.store, "ASK");
	await h.orchestratorSteer(answerTo(B, BLOCKED));
	await settle(h);
	setReplyRule(h.store, "ALLOW");
	const fresh = (await h.items()).filter((item) => !before.has(item.actionHash));
	expect(fresh, "the item of the blocked steer").toHaveLength(1);
	return fresh[0]!.actionHash;
}

async function openBlocked() {
	const h = await openWaiting();
	await h.stop(B, NEEDS_HUMAN);
	return { ...h, hash: await blockedItem(h) };
}

const reasonsOf = async (store: string, hash: string) => (await recordsOf(store, hash)).map((record) => [record.reason, record.by]);

describe("a gate item and a later steer", () => {
	it("closes as overtaken by the host when a steer of the orchestrator reaches that team lead", { timeout: TIMEOUT }, async () => {
		const h = await openBlocked();
		await steerReaches(h, B);
		await expectOpen(h, [], "after the steer reached the lead");
		expect(await reasonsOf(h.store, h.hash)).toEqual([["overtaken", "host"]]);
		expect((await recordsOf(h.store, h.hash))[0]!.item).toMatchObject({ childId: B, text: BLOCKED });
		expect(await pressItem(h.oversight, h.hash, "allow")).toBe("unknown");
		expect(await reasonsOf(h.store, h.hash), "a later press changes nothing").toEqual([["overtaken", "host"]]);
	});

	it("stays open when the engineer allows another item of that lead, and can still be allowed", { timeout: TIMEOUT }, async () => {
		const h = await openBlocked();
		const second = await blockedItem(h);
		expect(await pressItem(h.oversight, h.hash, "allow")).toBe("sent");
		await expectOpen(h, [second], "after the Allow of the first");
		expect(await reasonsOf(h.store, second)).toEqual([]);
		expect(await pressItem(h.oversight, second, "allow")).toBe("sent");
		expect(await reasonsOf(h.store, second)).toEqual([["allowed", "engineer"]]);
	});

	it.each(["refused", "fails"] as const)("stays with no record when the steer of the orchestrator is %s", { timeout: TIMEOUT }, async (answer) => {
		const h = await openBlocked();
		h.route.answer = answer;
		await h.orchestratorSteer(answerTo(B));
		expect(h.steers, "the steer got to the route").toEqual([{ childId: B, text: answerTo(B).text }]);
		await expectOpen(h, [h.hash], "after a steer that did not reach the lead");
		expect(await closedRecords(h.store)).toEqual([]);
	});

	it("stays when the steer reaches another team lead, and when the lead only stops again", { timeout: TIMEOUT }, async () => {
		const h = await openBlocked();
		await h.stop(A, NEEDS_HUMAN);
		await steerReaches(h, A);
		await h.stop(B, NOT_WAITING);
		await h.stop(B, NEEDS_HUMAN);
		await expectOpen(h, [h.hash], "after a steer to another lead and two stops");
		expect(await closedRecords(h.store)).toEqual([]);
	});

	it("leaves an item that opens after the steer", { timeout: TIMEOUT }, async () => {
		const h = await openWaiting();
		await h.stop(B, NEEDS_HUMAN);
		await steerReaches(h, B);
		await h.stop(B, NEEDS_HUMAN);
		const hash = await blockedItem(h);
		await h.stop(B, NEEDS_HUMAN);
		await expectOpen(h, [hash], "an item newer than the steer");
		expect(await closedRecords(h.store)).toEqual([]);
	});

	it("is overtaken also after a host restart, and the record stays after the next one", { timeout: TIMEOUT }, async () => {
		const h = await openBlocked();
		await h.close();
		const next = await openWaiting({}, h.store, testClock(START + 60_000));
		await next.stop(B, NEEDS_HUMAN);
		await steerReaches(next, B);
		await expectOpen(next, [], "after the steer");
		await next.close();
		expect(await reasonsOf(h.store, h.hash)).toEqual([["overtaken", "host"]]);
	});
});

describe("a held board steer", () => {
	async function openHeld() {
		const h = await openWaiting();
		await h.stop(B, NEEDS_HUMAN);
		const [hash] = await holdPost(h, "peer post");
		return { ...h, hash: hash! };
	}

	it("has no record at the steer, and is overtaken by the host at the first stop after it", { timeout: TIMEOUT }, async () => {
		const h = await openHeld();
		await steerReaches(h, B);
		await expectOpen(h, [h.hash], "after the steer, before a stop");
		expect(await closedRecords(h.store)).toEqual([]);
		await h.stop(B, NEEDS_HUMAN);
		await expectOpen(h, [], "after the stop");
		expect(await reasonsOf(h.store, h.hash)).toEqual([["overtaken", "host"]]);
	});

	it.each([
		["allow", "allowed", "sent"],
		["deny", "denied", "denied"],
	] as const)("records %s of the engineer as %s", { timeout: TIMEOUT }, async (decision, reason, outcome) => {
		const h = await openHeld();
		expect(await pressItem(h.oversight, h.hash, decision)).toBe(outcome);
		expect(await reasonsOf(h.store, h.hash)).toEqual([[reason, "engineer"]]);
		// A steer and a stop after the press close nothing again.
		await steerReaches(h, B);
		await h.stop(B, NEEDS_HUMAN);
		await expectOpen(h, [], "after the stop");
		expect(await reasonsOf(h.store, h.hash)).toEqual([[reason, "engineer"]]);
	});

	it("has no record while the send of an Allow fails", { timeout: TIMEOUT }, async () => {
		const h = await openHeld();
		h.route.answer = "refused";
		expect(await pressItem(h.oversight, h.hash, "allow")).toBe("error");
		expect(await closedRecords(h.store)).toEqual([]);
		h.route.answer = "queued";
		expect(await pressItem(h.oversight, h.hash, "allow")).toBe("sent");
		expect(await reasonsOf(h.store, h.hash)).toEqual([["allowed", "engineer"]]);
	});
});
