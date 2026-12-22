import { afterEach, describe, expect, it } from "vitest";
import { closeAll, openTestHost, unreadCountOf } from "./test_support/board_seat_support.ts";
import type { BoardArgs, BoardFamilyHost } from "./board_family_contract.ts";

afterEach(closeAll);

const HOST_TIMEOUT = 30_000;

/** beta posts one new thread. Returns its id from the host read. */
async function betaThread(host: BoardFamilyHost, channel: string, text: string): Promise<string> {
	const post = await host.callBoard("beta", `seed-${text}`, { action: "post", new_channel_name: channel, text });
	expect(post.ok, "the seed post must succeed").toBe(true);
	return (await host.boardPosts()).find((row) => row.text === text)!.threadId;
}

async function unreadOfAlpha(host: BoardFamilyHost, dialogId: string, args: BoardArgs): Promise<number> {
	return unreadCountOf(await host.callBoard("alpha", dialogId, args));
}

describe("the unread count of a seat across threads", () => {
	it("counts nothing for a thread it read before it read another thread", async () => {
		const host = await openTestHost();
		const a = await betaThread(host, "blockers", "thread a");
		const b = await betaThread(host, "blockers-b", "thread b");
		expect(await unreadOfAlpha(host, "a-1", { action: "read_thread", thread_id: a })).toBe(1);
		expect(await unreadOfAlpha(host, "b-1", { action: "read_thread", thread_id: b })).toBe(1);
		expect(await unreadOfAlpha(host, "a-2", { action: "read_thread", thread_id: a })).toBe(0);
	}, HOST_TIMEOUT);

	it("counts only the channel that list_threads names, and leaves the other channel unread", async () => {
		const host = await openTestHost();
		await betaThread(host, "blockers", "blocker");
		await betaThread(host, "notes", "note");
		expect(await unreadOfAlpha(host, "list-1", { action: "list_threads", channel_name: "blockers" })).toBe(1);
		expect(await unreadOfAlpha(host, "list-2", { action: "list_threads", channel_name: "notes" })).toBe(1);
		expect(await unreadOfAlpha(host, "list-3", { action: "list_threads", channel_name: "blockers" })).toBe(0);
	}, HOST_TIMEOUT);

	it("leaves a thread unread when the list_threads page does not show it", async () => {
		const host = await openTestHost();
		const older = await betaThread(host, "blockers", "older");
		const post = await host.callBoard("beta", "seed-newer", { action: "post", channel_name: "blockers", text: "newer" });
		expect(post.ok, "the second post must succeed").toBe(true);
		expect(await unreadOfAlpha(host, "page-1", { action: "list_threads", channel_name: "blockers", limit: 1 })).toBe(1);
		expect(await unreadOfAlpha(host, "page-read", { action: "read_thread", thread_id: older })).toBe(1);
	}, HOST_TIMEOUT);
});
