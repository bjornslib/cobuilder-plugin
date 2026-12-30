// The waiting host with one open gate item of lead B: a steer of the orchestrator that the steer gate blocked.
import { expect } from "vitest";
import { answerTo, openWaiting, settle, type Waiting } from "../board_wake/held_item_scene.ts";
import { LEADS } from "../board_wake/steer_scene.ts";
import { NEEDS_HUMAN } from "../board_wake/waiting_scene.ts";
import { corePolicyData, editByHand } from "../test_support/policy_source_modules.ts";

const [, B] = LEADS;

export const BLOCKED = "Use the other store.";

/** The verdict of the rule `orchestrator-reply` in the policy file of the store. */
function setReplyRule(store: string, verdict: "ALLOW" | "ASK"): void {
	const core = corePolicyData();
	editByHand(`${store}.policy.json`, { ...core, rules: core.rules.map((rule) => (rule.id === "orchestrator-reply" ? { ...rule, verdict } : rule)) });
}

/** A blocked steer to lead B: a gate item. The rule is ALLOW again after it. */
export async function blockedItem(h: Waiting): Promise<string> {
	const before = new Set((await h.items()).map((item) => item.actionHash));
	setReplyRule(h.store, "ASK");
	await h.orchestratorSteer(answerTo(B, BLOCKED));
	await settle(h);
	setReplyRule(h.store, "ALLOW");
	const fresh = (await h.items()).filter((item) => !before.has(item.actionHash));
	expect(fresh, "the item of the blocked steer").toHaveLength(1);
	return fresh[0]!.actionHash;
}

/** A new host where lead B stopped and waits, with one gate item on it. */
export async function openBlocked() {
	const h = await openWaiting();
	await h.stop(B, NEEDS_HUMAN);
	return { ...h, hash: await blockedItem(h) };
}
