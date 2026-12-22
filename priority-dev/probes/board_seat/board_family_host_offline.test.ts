import { afterEach, describe, expect, it } from "vitest";
import { closeAll, openTestHost } from "./test_support/board_seat_support.ts";

afterEach(closeAll);

const KEY_NAMES = ["NVIDIA_API_KEY", "OPENROUTER_API_KEY", "OLLAMA_API_KEY"];

describe("no model-provider call", () => {
	it("runs a full seat call sequence with no network call and no API key", async () => {
		// The trap can fail the test: a network call throws here, and a caught one still counts.
		const calls: string[] = [];
		const realFetch = globalThis.fetch;
		globalThis.fetch = ((input: unknown) => {
			calls.push(String(input));
			throw new Error(`network call in an offline test: ${String(input)}`);
		}) as typeof fetch;
		const savedKeys = KEY_NAMES.map((name) => [name, process.env[name]] as const);
		for (const name of KEY_NAMES) delete process.env[name];
		try {
			const host = await openTestHost();
			const post = await host.callBoard("alpha", "off-post", { action: "post", new_channel_name: "offline", text: "posted with no provider" });
			expect(post.ok).toBe(true);
			const rows = await host.boardPosts();
			expect(rows).toHaveLength(1);
			const read = await host.callBoard("beta", "off-read", { action: "read_thread", thread_id: rows[0]!.threadId });
			expect(read.ok).toBe(true);
			expect(calls).toEqual([]);
		} finally {
			globalThis.fetch = realFetch;
			for (const [name, value] of savedKeys) if (value !== undefined) process.env[name] = value;
		}
	}, 30_000);
});