import { afterEach, describe, expect, it } from "vitest";
import { runToKill } from "./test_support/kill_board_host.ts";
import {
	closeHost,
	closeSeatHosts,
	type KillPoint,
	NOT_RUN,
	openSeatHost,
	outcomesOf,
	postsOf,
	stateOf,
	tempStore,
	UNKNOWN,
} from "./test_support/seat_call_modules.ts";

afterEach(closeSeatHosts);

const CASES: { point: KillPoint; does: string; calls: { requestId: string; posts: number; outcome: string }[] }[] = [
	{
		point: "after-commit",
		does: "keeps the post once after a kill between the Durable commit and the done write",
		calls: [{ requestId: "first", posts: 1, outcome: UNKNOWN }],
	},
	{
		point: "before-commit",
		does: "never posts a call killed in-flight before the commit",
		calls: [{ requestId: "first", posts: 0, outcome: UNKNOWN }],
	},
	{
		point: "queued",
		does: "never posts a call killed while queued, nor the in-flight call ahead of it",
		calls: [
			{ requestId: "first", posts: 0, outcome: UNKNOWN },
			{ requestId: "second", posts: 0, outcome: NOT_RUN },
		],
	},
];

describe("a host kill runs no board call twice", () => {
	for (const { point, does, calls } of CASES) {
		it(does, async () => {
			const storeFile = await tempStore();
			const end = await runToKill(storeFile, point);
			expect(end.signal, `the host must reach the kill point "${point}" (exit ${end.code})\n${end.output}`).toBe("SIGKILL");

			const restarted = await openSeatHost(storeFile);
			for (const call of calls) {
				expect(await stateOf(restarted, call.requestId)).toBe("unknown");
				expect(await postsOf(restarted, call.requestId)).toBe(call.posts);
			}
			const seedAuthor = (await restarted.boardPosts()).find((post) => post.text === "seed")!.author;

			// The same seat loads its Durable conversation and runs a new call; an open turn would run first.
			const after = await restarted.callBoard("alpha", "after-restart", { action: "post", new_channel_name: "later", text: "after" });
			expect(after.ok, "the restarted seat must run a new call").toBe(true);
			expect((await restarted.boardPosts()).find((post) => post.text === "after")?.author, "the seat must survive the restart").toBe(seedAuthor);
			for (const call of calls) expect(await postsOf(restarted, call.requestId)).toBe(call.posts);
			await closeHost(restarted);

			const again = await openSeatHost(storeFile);
			for (const call of calls) {
				expect(await stateOf(again, call.requestId)).toBe("unknown");
				expect(await postsOf(again, call.requestId)).toBe(call.posts);
			}
			const outcomes = await outcomesOf(again);
			expect(outcomes).toHaveLength(calls.length);
			for (const call of calls) {
				expect(outcomes.filter((o) => o.request_id === call.requestId)).toEqual([
					expect.objectContaining({ request_id: call.requestId, action: "reply", thread_id: expect.any(String), outcome: call.outcome }),
				]);
			}
		}, 60_000);
	}
});
