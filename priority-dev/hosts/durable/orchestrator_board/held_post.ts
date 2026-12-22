import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDocFamily, type Harness } from "@earendil-works/pi-durable";
import type { BoardPostArgs } from "./run_board_post.ts";

export const HELD_POST_KIND = "priority.held_post";

/** A post that the gate did not allow yet, keyed by its action hash. `args` is redacted. */
export type HeldPost = { actionHash: string; args: BoardPostArgs; state: "held" | "posted" | "denied" };

const HeldPosts = defineDocFamily<HeldPost, HeldPost>({
	kind: HELD_POST_KIND,
	version: 1,
	family: true,
	scope: "session",
	initial: (seed) => seed,
	checkpointWhen: () => false,
});

/** Keep a post as held. The same post asked again after a press is held again. */
export async function holdPost(harness: Harness, actionHash: string, args: BoardPostArgs): Promise<void> {
	await harness.commit(async (tx) => {
		const held = await tx.doc(HeldPosts, actionHash, { actionHash, args, state: "held" });
		held.state = "held";
	}, BACKGROUND_CONTEXT);
}

/** Mark the held post of an action hash as denied, so it is never posted. */
export async function denyHeldPost(harness: Harness, actionHash: string): Promise<void> {
	const held = await harness.snapshot(HeldPosts, actionHash, BACKGROUND_CONTEXT);
	if (held === undefined) return;
	await harness.commit(async (tx) => {
		(await tx.doc(HeldPosts, actionHash, held as HeldPost)).state = "denied";
	}, BACKGROUND_CONTEXT);
}
