import { describe, it } from "vitest";
import { expectHeldRaiser, expectSteers, line, openBlockerHost, postIn, raise, settle, write } from "./blocker_scene.ts";
import { openWaiting } from "./held_item_scene.ts";
import { LEADS } from "./steer_scene.ts";
import { NEEDS_HUMAN } from "./waiting_scene.ts";
import { expectInputs, stillInputs } from "./wake_scene.ts";

// Slice 29 of priority-dev-board: a `post` with `thread_id` is a reply, so in a blocker thread it reaches the raiser too.

const TIMEOUT = 90_000;
const [A, B, C] = LEADS;
const WRITERS = [
	["another lead", B],
	["the orchestrator", "orchestrator"],
];

describe("a post into a blocker thread", () => {
	it.each(WRITERS)("by %s that names nobody steers the raiser once for each new message", { timeout: TIMEOUT }, async (_case, by) => {
		const h = await openBlockerHost();
		const thread = await raise(h);
		await postIn(h, by!, thread, "first answer");
		await expectSteers(h, [line(A, thread)], "after the first answer");
		h.clock.advance(3_600_000);
		await expectSteers(h, [line(A, thread)], "an hour later");
		await postIn(h, by!, thread, "second answer");
		await expectSteers(h, [line(A, thread), line(A, thread)], "after the second answer");
	});

	it.each(WRITERS)("by %s that names a third lead steers that lead and the raiser", { timeout: TIMEOUT }, async (_case, by) => {
		const h = await openBlockerHost();
		const thread = await raise(h);
		await postIn(h, by!, thread, "ask the third", [h.addresses[C]!]);
		await expectSteers(h, [line(A, thread), line(C, thread)]);
	});

	it("that names the orchestrator wakes the orchestrator and the raiser", { timeout: TIMEOUT }, async () => {
		const h = await openBlockerHost();
		const thread = await raise(h);
		await settle(h);
		await expectInputs(h, 1, "of the blocker");
		await postIn(h, B, thread, "both of you", ["/root"]);
		await expectSteers(h, [line(A, thread)]);
		await expectInputs(h, 2, "of the blocker and of the post");
	});

	it("by the raiser wakes nobody", { timeout: TIMEOUT }, async () => {
		const h = await openBlockerHost();
		const thread = await raise(h);
		await settle(h);
		await expectInputs(h, 1, "of the blocker");
		await postIn(h, A, thread, "more facts");
		await expectSteers(h, []);
		await stillInputs(h, 1, "after the post of the raiser");
	});
});

describe("a post into a blocker thread of a raiser that waits on the engineer", () => {
	it.each(WRITERS)("by %s opens one attention item and sends no steer", { timeout: TIMEOUT }, async (_case, by) => {
		const h = await openWaiting();
		const thread = await raise(h);
		await h.stop(A, NEEDS_HUMAN);
		await postIn(h, by!, thread, "the answer");
		await expectHeldRaiser(h, thread);
	});
});

describe("a post that answers no blocker", () => {
	it("with no thread_id, also into the channel blockers, steers only the leads that it names", { timeout: TIMEOUT }, async () => {
		const h = await openBlockerHost();
		await raise(h);
		await write(h, B, { action: "post", channel_name: "blockers", text: "no names" });
		await write(h, "orchestrator", { action: "post", channel_name: "blockers", text: "no names either" });
		await expectSteers(h, []);
		const { threadId } = await write(h, B, { action: "post", channel_name: "blockers", text: "for the third", agents_to_notify: [h.addresses[C]!] });
		await expectSteers(h, [line(C, threadId)]);
	});

	it("into a thread that no blocker started steers only the leads that it names", { timeout: TIMEOUT }, async () => {
		const h = await openBlockerHost();
		const { threadId } = await write(h, A, { action: "post", new_channel_name: "blockers", text: "a plain post" });
		await postIn(h, B, threadId, "no names");
		await postIn(h, "orchestrator", threadId, "no names either");
		await expectSteers(h, []);
		await postIn(h, B, threadId, "for the third", [h.addresses[C]!]);
		await expectSteers(h, [line(C, threadId)]);
	});
});
