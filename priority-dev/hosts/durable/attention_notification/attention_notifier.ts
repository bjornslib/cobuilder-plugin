import type { SteerDeps } from "../steer_delivery/steer_team_lead_tool.ts";
import { type AttentionDeps, type AttentionItem, openAttention } from "./attention_item.ts";

/** Sends one attention item to the engineer, at the level of the item. */
export type Notifier = { send(item: AttentionItem): Promise<void> };

/** `notifier` gets each new item. */
export type NotifyDeps = AttentionDeps & { notifier: Notifier };

/**
 * The `onBlocked` seam of `steerTeamLead`: open the attention item of the ASK or DENY, and send it when it is new.
 * The item is open before the send, so a send that fails rejects with its error and leaves the item in the waiting-work report.
 */
export function attentionOnBlocked(deps: NotifyDeps): (decision: Parameters<NonNullable<SteerDeps["onBlocked"]>>[0], childId?: string) => Promise<void> {
	return async (decision, childId) => {
		const item = await openAttention(decision, childId, deps);
		if (item !== null) await deps.notifier.send(item);
	};
}
