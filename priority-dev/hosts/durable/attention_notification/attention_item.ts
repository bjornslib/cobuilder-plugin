import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDocFamily, type Harness } from "@earendil-works/pi-durable";
import type { GateDecision, OrchestratorState } from "../steer_gate/steer_gate.ts";
import { attentionLevel, type AttentionLevel } from "./attention_level.ts";

/** The document kind that the waiting-work report reads. A document that is not retired is an open attention item. */
export const ATTENTION_ITEM_KIND = "priority.attention_item";

/** One attention item: the ASK or DENY of the steer gate that waits for the engineer. */
export type AttentionItem = {
	childId: string;
	level: AttentionLevel;
	verdict: "ASK" | "DENY";
	ruleId: string;
	actionHash: string;
	readingHash: string;
};

/** What `openAttention` needs besides the decision: the Durable harness, and the state that holds the newest Reading of each team lead. */
export type AttentionDeps = { harness: Harness; state(): OrchestratorState };

const AttentionItems = defineDocFamily<AttentionItem, AttentionItem>({
	kind: ATTENTION_ITEM_KIND,
	version: 1,
	family: true,
	scope: "session",
	initial: (seed) => seed,
	checkpointWhen: () => false,
});

/**
 * Open the attention item of an ASK or a DENY, keyed by its action hash. Returns the item, or null when the action hash
 * already has an open item (nothing is then written). Throws on an ALLOW, which waits for nobody.
 */
export async function openAttention(d: GateDecision, childId: string, deps: AttentionDeps): Promise<AttentionItem | null> {
	if (d.verdict === "ALLOW") throw new Error(`An ALLOW decision opens no attention item (action ${d.actionHash})`);
	if ((await deps.harness.snapshot(AttentionItems, d.actionHash, BACKGROUND_CONTEXT)) !== undefined) return null;
	const item: AttentionItem = {
		childId,
		level: attentionLevel(deps.state().newestReadings[childId]),
		verdict: d.verdict,
		ruleId: d.ruleId,
		actionHash: d.actionHash,
		readingHash: d.readingHash,
	};
	await deps.harness.commit(async (tx) => {
		await tx.doc(AttentionItems, item.actionHash, item);
	}, BACKGROUND_CONTEXT);
	return item;
}

/** Retire the item of an action hash, so the waiting-work report no longer lists it. */
export async function closeAttention(harness: Harness, actionHash: string): Promise<void> {
	await harness.commit(async (tx) => {
		await tx.retireDoc(AttentionItems, actionHash);
	}, BACKGROUND_CONTEXT);
}
