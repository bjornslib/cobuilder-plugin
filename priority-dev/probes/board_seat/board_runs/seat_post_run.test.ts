import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadRunSeatPost } from "../test_support/board_seat_modules.ts";
import { THREAD_ID } from "../test_support/board_seat_support.ts";

const dirs: string[] = [];
afterEach(async () => {
	for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

async function runOnTempStore() {
	const runSeatPost = await loadRunSeatPost();
	const dir = await mkdtemp(join(tmpdir(), "board-seat-run-"));
	dirs.push(dir);
	return runSeatPost({ storeFile: join(dir, "store.sqlite"), leadIds: ["alpha", "beta"] });
}

describe("seat_post_run", () => {
	it("gives the record its output: thread ids, unread count, seat addresses, and call times", async () => {
		const output = await runOnTempStore();

		// The thread ids of Board 0.13 against the steer pattern of ADR-0055.
		expect(output.threadIds.length).toBeGreaterThan(0);
		for (const id of output.threadIds) expect(id).toMatch(THREAD_ID);

		// The pinned call sequence: alpha posts, beta replies, alpha reads, beta replies, alpha reads.
		// The last read counts the one post newer than the seat's last_read_message_id.
		expect(output.unreadCount).toBe(1);

		expect(Object.keys(output.seatAddresses).sort()).toEqual(["alpha", "beta"]);
		expect(output.seatAddresses.alpha).not.toBe(output.seatAddresses.beta);
		expect(output.seatAddresses.alpha!.length).toBeGreaterThan(0);

		// The time of 20 calls, as min, median, and max.
		expect(output.callCount).toBe(20);
		expect(output.callTimesMs.min).toBeGreaterThanOrEqual(0);
		expect(output.callTimesMs.min).toBeLessThanOrEqual(output.callTimesMs.median);
		expect(output.callTimesMs.median).toBeLessThanOrEqual(output.callTimesMs.max);
	}, 60_000);

	it("states the author on the saved post of each of the three members", async () => {
		const output = await runOnTempStore();
		expect(output.authors, "the output must state the authors").toBeDefined();
		expect(output.authors.alpha).toBe(output.seatAddresses.alpha);
		expect(output.authors.beta).toBe(output.seatAddresses.beta);
		expect(output.authors.orchestrator).toBe("/root");
		expect(new Set(Object.values(output.authors)).size).toBe(3);
	}, 60_000);

	it("states the model requests of an idle seat call and the Board section", async () => {
		const output = await runOnTempStore();
		// One request makes the tool call, and one ends the turn.
		expect(output.idleSeatCall).toEqual({ modelRequests: 2, boardSectionInSystemPrompt: true });
	}, 60_000);
});
