// The board steer of a lead that waits on the engineer: it is kept with its attention item, and his press decides it.
// The item of such a held wake also closes with no press: a later steer reached the lead, and the lead stopped again.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, defineDocFamily, type Harness, type Transaction } from "@earendil-works/pi-durable";
import { findAttention, retireAttention } from "../attention_notification/attention_item.ts";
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

/** The lead of each held wake, by action hash. `reached`: a later steer reached the lead, so its next stop closes the wake. */
const HeldWakes = defineDoc<{ open: Record<string, { childId: string; reached: boolean }> }>({
	kind: "priority.held_board_wakes",
	version: 1,
	scope: "session",
	initial: () => ({ open: {} }),
	checkpointWhen: () => false,
});

/** Keep the steer, then open its attention item and send it to the engineer. One action hash opens one item. */
export async function askEngineer(deps: Omit<NotifyDeps, "steer"> & { now(): number }, decision: GateDecision, steer: BoardSteer): Promise<void> {
	await deps.harness.commit(async (tx) => {
		await tx.doc(HeldSteers, decision.actionHash, steer);
		(await tx.doc(HeldWakes)).open[decision.actionHash] ??= { childId: steer.childId, reached: false };
	}, BACKGROUND_CONTEXT);
	await attentionOnBlocked({ ...deps, steer: { text: steer.text, now: deps.now } })(decision, steer.childId);
}

/** The held board steer of an attention item, or undefined for an item of another kind. */
export function findHeldSteer(harness: Harness, actionHash: string): Promise<Readonly<BoardSteer> | undefined> {
	return harness.snapshot(HeldSteers, actionHash, BACKGROUND_CONTEXT);
}

async function retireWake(tx: Transaction, actionHash: string): Promise<void> {
	delete (await tx.doc(HeldWakes)).open[actionHash];
	await tx.retireDoc(HeldSteers, actionHash);
	await retireAttention(tx, actionHash);
}

/** Close the item of a held board steer, and drop the steer in the same commit. */
export async function closeHeldSteer(harness: Harness, actionHash: string): Promise<void> {
	await harness.commit((tx) => retireWake(tx, actionHash), BACKGROUND_CONTEXT);
}

/** The held wakes of a lead whose item is open now. A steer that is sent after this call is later than each of them. */
export async function openWakesOf(harness: Harness, childId: string): Promise<string[]> {
	const held = await harness.snapshot(HeldWakes, BACKGROUND_CONTEXT);
	const open: string[] = [];
	for (const [actionHash, wake] of Object.entries(held?.open ?? {})) {
		if (wake.childId === childId && (await findAttention(harness, actionHash)) !== undefined) open.push(actionHash);
	}
	return open;
}

/** A steer reached the lead of these wakes. */
export async function markWakesReached(tx: Transaction, actionHashes: string[]): Promise<void> {
	const { open } = await tx.doc(HeldWakes);
	for (const actionHash of actionHashes) if (open[actionHash] !== undefined) open[actionHash].reached = true;
}

/** Close each held wake of a lead that a steer reached. The caller commits this with a new stop of the lead. */
export async function closeReachedWakes(tx: Transaction, childId: string): Promise<void> {
	const { open } = await tx.doc(HeldWakes);
	const reached = Object.keys(open).filter((actionHash) => open[actionHash]!.childId === childId && open[actionHash]!.reached);
	for (const actionHash of reached) await retireWake(tx, actionHash);
}
