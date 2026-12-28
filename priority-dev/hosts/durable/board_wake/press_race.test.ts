import { describe, expect, it } from "vitest";
import { pressItem } from "../engineer_channels/engineer_press.ts";
import { corePolicyData, editByHand } from "../test_support/policy_source_modules.ts";
import { openHeldItem, openWaiting } from "./held_item_scene.ts";
import { LEADS } from "./steer_scene.ts";

// Slice 18 of priority-dev-board: two presses at once on one item, and one `attention_opened` for each item of an orchestrator tool.

const TIMEOUT = 90_000;
const [, B] = LEADS;

describe("two presses at once on the item of a waiting lead", () => {
	it("Allow and Allow send the line once", { timeout: TIMEOUT }, async () => {
		const h = await openHeldItem();
		const outcomes = await Promise.all([pressItem(h.oversight, h.hash, "allow"), pressItem(h.oversight, h.hash, "allow")]);
		expect(h.steers).toHaveLength(1);
		expect(outcomes.toSorted()).toEqual(["duplicate", "sent"]);
	});

	it.each([
		["Allow first", "allow", "deny"],
		["Deny first", "deny", "allow"],
	] as const)("Allow and Deny, %s: one takes effect, and the orchestrator is told once", { timeout: TIMEOUT }, async (_name, first, second) => {
		const h = await openHeldItem();
		const outcomes = await Promise.all([pressItem(h.oversight, h.hash, first), pressItem(h.oversight, h.hash, second)]);
		expect(outcomes).toEqual([first === "allow" ? "sent" : "denied", "duplicate"]);
		expect(h.steers).toHaveLength(first === "allow" ? 1 : 0);
		expect(await h.told()).toHaveLength(1);
		expect(await h.items()).toEqual([]);
	});
});

describe("an attention item of an orchestrator tool", () => {
	it.each<[string, (h: Awaited<ReturnType<typeof openWaiting>>) => Promise<string>]>([
		["a blocked steer_team_lead", (h) => h.orchestratorSteer({ childId: B, text: "Use the session store.", followsD1: false })],
		["a held board_post", (h) => h.orchestratorPost({ action: "post", new_channel_name: "findings", text: "held post" })],
	])("of %s reaches observe as attention_opened once", { timeout: TIMEOUT }, async (_name, call) => {
		const opened: string[] = [];
		const h = await openWaiting({ observe: (event) => void (event.kind === "attention_opened" && opened.push(event.item.actionHash)) });
		const core = corePolicyData();
		const rules = [...core.rules, { id: "hold-replies", kinds: ["reply"], verdict: "ASK", scope: "steer" }, { id: "hold-posts", kinds: ["board-post"], verdict: "ASK" }];
		editByHand(`${h.store}.policy.json`, { ...core, rules } as typeof core);
		await call(h);
		const items = await h.items();
		expect(items, "one open item").toHaveLength(1);
		expect(opened).toEqual([items[0]!.actionHash]);
	});
});
