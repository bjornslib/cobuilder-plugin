import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { context } from "../test_support/transcript_reader.ts";
import { makeStore } from "./board_scene.ts";
import { HeldPosts, holdPost } from "./held_post.ts";

describe("holdPost", () => {
	it.each(["posted", "denied"] as const)("does not hold a %s post again for the task that held it, and does for another task", async (decided) => {
		const dir = await mkdtemp(join(tmpdir(), "held-post-"));
		try {
			await makeStore(join(dir, "store.sqlite"), "none", async (harness) => {
				const hold = (heldBefore: boolean) => holdPost(harness, "hash", { action: "post", text: "Done." }, async () => heldBefore);
				const state = async () => (await harness.snapshot(HeldPosts, "hash", context))?.state;

				expect(await hold(false)).toBe("held");
				await harness.commit(async (tx) => {
					(await tx.doc(HeldPosts, "hash", { actionHash: "hash", args: { action: "post" }, state: "held" })).state = decided;
				}, context);

				expect(await hold(true)).toBe(decided);
				expect(await state()).toBe(decided);
				expect(await hold(false)).toBe("held");
				expect(await state()).toBe("held");
				return {};
			});
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
	});
});
