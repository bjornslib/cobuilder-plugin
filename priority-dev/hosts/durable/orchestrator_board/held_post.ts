import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDocFamily, type Harness, type Transaction } from "@earendil-works/pi-durable";
import type { BoardPostArgs } from "./run_board_post.ts";

export const HELD_POST_KIND = "priority.held_post";

/** A post that the gate did not allow yet, keyed by its action hash. `args` is redacted. */
export type HeldPost = { actionHash: string; args: BoardPostArgs; state: "held" | "posted" | "denied"; };

export const HeldPosts = defineDocFamily<HeldPost, HeldPost>({
	kind: HELD_POST_KIND,
	version: 1,
	family: true,
	scope: "session",
	initial: (seed) => seed,
	checkpointWhen: () => false,
});

/** Keep a post as held, and run `also` in the same commit. The same post asked again after a press is held again. */
export async function holdPost(harness: Harness, actionHash: string, args: BoardPostArgs, also: (tx: Transaction) => Promise<void>): Promise<void> {
	await harness.commit(async (tx) => {
		const held = await tx.doc(HeldPosts, actionHash, { actionHash, args, state: "held" });
		held.state = "held";
		await also(tx);
	}, BACKGROUND_CONTEXT);
}
