import { afterEach, describe, expect, it } from "vitest";
import { closeAll, openTestHost } from "./test_support/board_seat_support.ts";

afterEach(closeAll);

const SEAT_CALLS = 200;

describe("a long-lived host", () => {
	it(`keeps working after ${SEAT_CALLS} seat calls`, async () => {
		const host = await openTestHost();
		for (let i = 0; i < SEAT_CALLS; i++) {
			expect((await host.callBoard("alpha", `long-help-${i}`, { action: "help" })).ok, `seat call ${i}`).toBe(true);
		}
		const post = await host.callBoard("alpha", "long-post", { action: "post", new_channel_name: "late", text: "posted after many calls" });
		expect(post.ok, "the late post must succeed").toBe(true);
		const rows = await host.boardPosts();
		expect(rows.map((row) => row.text)).toEqual(["posted after many calls"]);
		// The result is this post's own result: it names the new thread, which no earlier call could.
		expect(post.ok ? post.text : "").toContain(rows[0]!.threadId);
	}, 300_000);
});
