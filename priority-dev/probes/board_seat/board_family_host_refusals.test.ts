import { afterEach, describe, expect, it } from "vitest";
import { closeAll, quotedField, refusalReason, seededThread } from "./test_support/board_seat_support.ts";

afterEach(closeAll);

const HOST_TIMEOUT = 30_000;

describe("the refusals of a seat call", () => {
	it("refuses set_status and leaves the board unchanged", async () => {
		const { host, threadId } = await seededThread();
		const before = await host.boardPosts();
		const result = await host.callBoard("alpha", "refuse-status", {
			action: "set_status",
			thread_id: threadId,
			status: "completed",
			comment: "done",
		});
		expect(result.ok).toBe(false);
		expect(refusalReason(result)).not.toBe("");
		expect(await host.boardPosts()).toHaveLength(before.length);
		// The thread is still open: a closed thread rejects replies.
		expect((await host.callBoard("beta", "after-status", { action: "reply", thread_id: threadId, text: "still open" })).ok).toBe(true);
	}, HOST_TIMEOUT);

	it("refuses a foreign target_agent and allows the seat's own", async () => {
		const { host, threadId } = await seededThread();
		const own = quotedField(await host.callBoard("alpha", "foreign-help", { action: "help" }), "agent_name");
		const before = await host.boardPosts();
		const foreign = await host.callBoard("alpha", "foreign-sub", { action: "subscribe", thread_id: threadId, target_agent: "/root" });
		expect(foreign.ok).toBe(false);
		expect(refusalReason(foreign)).not.toBe("");
		expect(await host.boardPosts()).toHaveLength(before.length);
		expect((await host.callBoard("alpha", "own-sub", { action: "subscribe", thread_id: threadId, target_agent: own })).ok).toBe(true);
	}, HOST_TIMEOUT);

	it("refuses any board_id", async () => {
		const { host } = await seededThread();
		const realBoardId = quotedField(await host.callBoard("alpha", "boardid-help", { action: "help" }), "board_id");
		// The control shows the action itself is allowed, and only the board_id draws the refusal.
		expect((await host.callBoard("alpha", "boardid-control", { action: "list_threads", channel_name: "blockers" })).ok).toBe(true);
		const fake = await host.callBoard("alpha", "boardid-fake", { action: "list_threads", channel_name: "blockers", board_id: "not-a-board" });
		expect(fake.ok).toBe(false);
		const real = await host.callBoard("alpha", "boardid-real", { action: "list_threads", channel_name: "blockers", board_id: realBoardId });
		expect(real.ok).toBe(false);
		expect(refusalReason(real)).not.toBe("");
	}, HOST_TIMEOUT);

	it("gives ok false for a Board error, and saves nothing", async () => {
		const { host } = await seededThread();
		const before = await host.boardPosts();
		const result = await host.callBoard("alpha", "board-error", { action: "reply", text: "no thread named" });
		expect(result.ok, "a Board error is not success").toBe(false);
		expect(refusalReason(result)).toContain("thread_id");
		expect(await host.boardPosts()).toEqual(before);
	}, HOST_TIMEOUT);

	it("refuses a post of 8001 characters and accepts 8000", async () => {
		const { host } = await seededThread();
		const atLimit = "x".repeat(8000);
		const overLimit = "x".repeat(8001);
		expect((await host.callBoard("alpha", "post-8000", { action: "post", new_channel_name: "limit-ok", text: atLimit })).ok).toBe(true);
		const rows = await host.boardPosts();
		expect(rows.some((row) => row.text === atLimit)).toBe(true);
		const before = rows.length;
		const refusal = await host.callBoard("alpha", "post-8001", { action: "post", new_channel_name: "limit-over", text: overLimit });
		expect(refusal.ok).toBe(false);
		expect(refusalReason(refusal)).not.toBe("");
		const after = await host.boardPosts();
		expect(after).toHaveLength(before);
		expect(after.some((row) => row.text === overLimit)).toBe(false);
	}, HOST_TIMEOUT);
});