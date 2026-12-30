// A post that a lead thread does not hold yet: a stop or a steer. The store keeps it until the post is in the board, so the next host
// posts it after a kill, and the lead conversation shows it while its write is behind.
import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import { defineDoc, type Harness, type Transaction } from "@earendil-works/pi-durable";

/** `text` holds no vault value. `behind` says why the post is not in its thread, once it is late or its write failed. */
export type OwedPost = { mark: { stop: string } | { steer: string }; text: string; time: number; behind?: string };

/** Keyed by childId, then by the request id of the post. */
export type OwedPosts = Readonly<Record<string, Readonly<Record<string, OwedPost>>>>;

const OwedPostRecords = defineDoc<{ leads: Record<string, Record<string, OwedPost>> }>({
	kind: "priority.owed_posts",
	version: 1,
	scope: "session",
	initial: () => ({ leads: {} }),
	checkpointWhen: () => false,
});

/** Never rejects: no stop and no steer waits for this record, and a host that closed meanwhile keeps what it has. */
async function change(harness: Harness, childId: string, run: (posts: Record<string, OwedPost>) => void): Promise<void> {
	try {
		await harness.commit(async (tx) => {
			const { leads } = await tx.doc(OwedPostRecords);
			leads[childId] ??= {};
			run(leads[childId]!);
		}, BACKGROUND_CONTEXT);
	} catch (error) {
		console.error(`The lead thread of team lead ${childId} has no record of a post: ${error instanceof Error ? error.name : "unknown error"}`);
	}
}

export const keepOwed = (harness: Harness, childId: string, key: string, owed: OwedPost): Promise<void> =>
	change(harness, childId, (posts) => void (posts[key] = owed));

/** Changes nothing when the post is in its thread. */
export const markBehind = (harness: Harness, childId: string, key: string, behind: string): Promise<void> =>
	change(harness, childId, (posts) => {
		if (posts[key] !== undefined) posts[key]!.behind = behind;
	});

/** Inside the commit that puts the post, or what stands for it, into the store. */
export async function dropOwed(tx: Transaction, childId: string, key: string): Promise<void> {
	const posts = (await tx.doc(OwedPostRecords)).leads[childId];
	if (posts?.[key] !== undefined) delete posts[key];
}

export async function owedPosts(harness: Harness): Promise<OwedPosts> {
	return (await harness.snapshot(OwedPostRecords, BACKGROUND_CONTEXT))?.leads ?? {};
}
