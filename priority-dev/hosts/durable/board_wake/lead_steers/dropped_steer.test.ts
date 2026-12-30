import { DatabaseSync } from "node:sqlite";
import { setTimeout as pause } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import { textsOf } from "../../test_support/transcript_reader.ts";
import { postIn, raise, reply } from "../blocker_scene.ts";
import { openWaiting, settle, type Waiting } from "../held_item_scene.ts";
import { LEADS } from "../steer_scene.ts";
import { NOT_WAITING } from "../waiting_scene.ts";
import { START, testClock } from "../wake_host.ts";

// openrig-borrowings slice 13: a Board steer to a team lead that does not run is dropped, and the orchestrator gets one message.

const TIMEOUT = 90_000;
const [A, B, C] = LEADS;

/** The request ids of the messages about dropped steers that the store holds. */
function droppedIds(storeFile: string): string[] {
	const db = new DatabaseSync(storeFile, { readOnly: true });
	try {
		return (db.prepare("SELECT request_id FROM submissions WHERE request_id LIKE 'board-steer-dropped:%' ORDER BY id").all() as { request_id: string }[]).map((row) => row.request_id);
	} finally {
		db.close();
	}
}

/** The inputs of the orchestrator that the host wrote and that are no quoted posts of a board wake and no stops. */
const notices = async (h: Waiting) => (await textsOf(h.oversight.harness, h.oversight.orchestratorId, "user")).filter((text) => !text.startsWith("<board-data") && !text.startsWith("<team-lead-data") && !text.startsWith("CALL ") && !text.startsWith("STEER "));

const messageIdOf = async (h: Waiting, text: string) => (await h.posts()).find((post) => post.text === text)!.messageId;

/** Let the steers and the inputs that they cause end. */
async function drained(h: Waiting, ids: number): Promise<void> {
	await settle(h);
	for (let i = 0; i < 100 && droppedIds(h.store).length < ids; i++) {
		await pause(20);
		h.clock.advance(0);
	}
	await settle(h);
}

describe("a blocker reply to a raiser that does not run", () => {
	it("starts nothing, and gives the orchestrator one message with the lead and the thread", { timeout: TIMEOUT }, async () => {
		const h = await openWaiting();
		const thread = await raise(h, A);
		h.route.stopped.add(A);
		await reply(h, B, thread, "THE-ANSWER-text");
		await drained(h, 1);
		expect(droppedIds(h.store)).toEqual([`board-steer-dropped:${A}:${thread}:${await messageIdOf(h, "THE-ANSWER-text")}`]);
		const [notice, ...more] = await notices(h);
		expect(more).toEqual([]);
		expect(notice).toContain(thread);
		expect([A, h.oversight.leadName(A)!].some((name) => notice!.includes(name)), notice).toBe(true);
		expect(notice).not.toContain("THE-ANSWER-text");
		expect(h.steers).toEqual([]);
		expect(h.route.restarts).toEqual([]);
	});

	it("gives one message for each reply", { timeout: TIMEOUT }, async () => {
		const h = await openWaiting();
		const thread = await raise(h, A);
		h.route.stopped.add(A);
		await reply(h, B, thread, "first");
		await drained(h, 1);
		await reply(h, C, thread, "second");
		await drained(h, 2);
		expect(droppedIds(h.store)).toEqual([
			`board-steer-dropped:${A}:${thread}:${await messageIdOf(h, "first")}`,
			`board-steer-dropped:${A}:${thread}:${await messageIdOf(h, "second")}`,
		]);
		expect(await notices(h)).toHaveLength(2);
	});
});

describe("a post that names a lead that does not run", () => {
	it("gives the message for that lead only, and steers the running one", { timeout: TIMEOUT }, async () => {
		const h = await openWaiting();
		h.route.stopped.add(B);
		await h.call(A, { action: "post", new_channel_name: "findings", text: "for two", agents_to_notify: [h.addresses[B]!, h.addresses[C]!] });
		await drained(h, 1);
		const post = (await h.posts()).find((row) => row.text === "for two")!;
		expect(droppedIds(h.store)).toEqual([`board-steer-dropped:${B}:${post.threadId}:${post.messageId}`]);
		expect(h.steers).toEqual([{ childId: C, text: `Read board thread ${post.threadId}` }]);
		expect(h.route.restarts).toEqual([]);
	});

	it("gives no message when the lead runs", { timeout: TIMEOUT }, async () => {
		const h = await openWaiting();
		const thread = await raise(h, A);
		await postIn(h, B, thread, "the lead runs");
		await drained(h, 0);
		expect(h.steers).toEqual([{ childId: A, text: `Read board thread ${thread}` }]);
		expect(droppedIds(h.store)).toEqual([]);
		expect(await notices(h)).toEqual([]);
	});
});

describe("a dropped steer and a host restart", () => {
	it("gives the message for a reply that the earlier host had not sent yet, and no second one at the next restart", { timeout: TIMEOUT }, async () => {
		const first = await openWaiting();
		const thread = await raise(first, A);
		// The host read the newest stop of each lead, so the next host has no missed stop to catch up.
		for (const lead of LEADS) await first.stop(lead, NOT_WAITING);
		// The clock stands still, so the steer is still kept when this host closes.
		await reply(first, B, thread, "kept over the restart");
		await first.close();

		const next = await openWaiting({}, first.store, testClock(START + 60_000));
		next.route.stopped.add(A);
		await drained(next, 1);
		expect(droppedIds(next.store)).toEqual([`board-steer-dropped:${A}:${thread}:${await messageIdOf(next, "kept over the restart")}`]);
		expect(await notices(next)).toHaveLength(1);
		await next.close();

		const third = await openWaiting({}, first.store, testClock(START + 120_000));
		third.route.stopped.add(A);
		await drained(third, 1);
		expect(droppedIds(third.store)).toHaveLength(1);
		expect(await notices(third)).toHaveLength(1);
	});
});
