import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDocFamily, type Harness, type Transaction } from "@earendil-works/pi-durable";
import type { BoardPostArgs } from "./run_board_post.ts";

export const HELD_POST_KIND = "priority.held_post";

/** A post that the gate did not allow yet, keyed by its action hash. `args` is redacted. */
export type HeldPost = { actionHash: string; args: BoardPostArgs; state: "held" | "posted" | "denied"; orchestratorId?: string };

export const HeldPosts = defineDocFamily<HeldPost, HeldPost>({
	kind: HELD_POST_KIND,
	version: 1,
	family: true,
	scope: "session",
	initial: (seed) => seed,
	checkpointWhen: () => false,
});

/**
 * Keep a post as held, and answer its state. `markTask` runs in the same commit: it marks the task that holds the post, and answers
 * whether that task held it before. Such a task does not hold a post again after an Allow or a Deny. Another task does.
 */
export async function holdPost(harness: Harness, actionHash: string, args: BoardPostArgs, markTask: (tx: Transaction) => Promise<boolean>, orchestratorId?: string): Promise<HeldPost["state"]> {
	return harness.commit(async (tx) => {
		const held = await tx.doc(HeldPosts, actionHash, { actionHash, args, state: "held", ...(orchestratorId === undefined ? {} : { orchestratorId }) });
		if ((await markTask(tx)) && held.state !== "held") return held.state;
		held.state = "held";
		return held.state;
	}, BACKGROUND_CONTEXT);
}
