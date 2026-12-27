// The board steer of a lead that waits on the engineer: it is kept with its attention item, and his press decides it.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDocFamily, type Harness } from "@earendil-works/pi-durable";
import { retireAttention } from "../attention_notification/attention_item.ts";
import { attentionOnBlocked, type NotifyDeps } from "../attention_notification/attention_notifier.ts";
import type { BoardSteer } from "../board_wake/lead_steers/send_lead_steer.ts";
import type { GateDecision } from "../steer_gate/steer_gate.ts";

const HeldSteers = defineDocFamily<BoardSteer, BoardSteer>({
	kind: "priority.held_board_steer",
	version: 1,
	family: true,
	scope: "session",
	initial: (seed) => seed,
	checkpointWhen: () => false,
});

/** Keep the steer, then open its attention item and send it to the engineer. One action hash opens one item. */
export async function askEngineer(deps: Omit<NotifyDeps, "steer"> & { now(): number }, decision: GateDecision, steer: BoardSteer): Promise<void> {
	await deps.harness.commit(async (tx) => {
		await tx.doc(HeldSteers, decision.actionHash, steer);
	}, BACKGROUND_CONTEXT);
	await attentionOnBlocked({ ...deps, steer: { text: steer.text, now: deps.now } })(decision, steer.childId);
}

/** The held board steer of an attention item, or undefined for an item of another kind. */
export function findHeldSteer(harness: Harness, actionHash: string): Promise<Readonly<BoardSteer> | undefined> {
	return harness.snapshot(HeldSteers, actionHash, BACKGROUND_CONTEXT);
}

/** Close the item of a held board steer, and drop the steer in the same commit. */
export async function closeHeldSteer(harness: Harness, actionHash: string): Promise<void> {
	await harness.commit(async (tx) => {
		await tx.retireDoc(HeldSteers, actionHash);
		await retireAttention(tx, actionHash);
	}, BACKGROUND_CONTEXT);
}
