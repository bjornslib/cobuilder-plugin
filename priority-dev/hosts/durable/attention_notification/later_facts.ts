// A later fact closes an open item with no press: a steer that reaches a team lead overtakes its gate items.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { Harness, Storage } from "@earendil-works/pi-durable";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { findHeldSteer } from "../waiting_lead/held_steer.ts";
import { type AttentionItem, openAttentionItems } from "./attention_item.ts";
import { closeItemIn } from "./closed_item.ts";

/** The items that a press of the engineer works on now. A fact never closes one of them. */
export const pressing = new Set<string>();

export type FactDeps = { harness(): Harness; storage(): Storage; now(): number };

/** The open items of the steer gate for one team lead. A held board steer is none: it waits for the next stop of the lead. */
async function gateItemsOf(d: FactDeps, childId: string): Promise<Readonly<AttentionItem>[]> {
	const items = (await openAttentionItems(d.harness(), d.storage())).filter((item) => item.childId === childId && item.kind === undefined);
	const held = await Promise.all(items.map((item) => findHeldSteer(d.harness(), item.actionHash)));
	return items.filter((_item, at) => held[at] === undefined);
}

function overtake(d: FactDeps, items: Readonly<AttentionItem>[]): Promise<void> {
	return d.harness().commit(async (tx) => {
		for (const item of items) {
			if (pressing.has(item.actionHash)) continue;
			await closeItemIn(tx, item.actionHash, item, { reason: "overtaken", by: "host", closedAt: d.now(), answer: "A later steer reached the team lead." });
		}
	}, BACKGROUND_CONTEXT);
}

/** `route` for the steers that the orchestrator sends itself, never for an Allow: one that reaches a lead overtakes the gate items that were open before its send. */
export function overtakingRoute(d: FactDeps, route: Pick<TeamLeadRoute, "steer">): Pick<TeamLeadRoute, "steer"> {
	return {
		async steer(childId, text) {
			const open = await gateItemsOf(d, childId);
			const answer = await route.steer(childId, text);
			if (answer === "queued" && open.length > 0) await overtake(d, open);
			return answer;
		},
	};
}
