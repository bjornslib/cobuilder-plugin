import { setTimeout as pause } from "node:timers/promises";
import { describe, expect, it, onTestFinished } from "vitest";
import { type BlockerHost, expectSteers, line, raise, reply, settle } from "./blocker_scene.ts";
import { openWaiting } from "./held_item_scene.ts";
import { LEADS, startSteerHost } from "./steer_scene.ts";
import { NEEDS_HUMAN } from "./waiting_scene.ts";
import { testClock } from "./wake_host.ts";
import { expectInputs, storeFile } from "./wake_scene.ts";

// Slice 29 of priority-dev-board: the answer in a blocker thread reaches the lead that raised it.

const TIMEOUT = 90_000;
const [A, B, C] = LEADS;

async function open() {
	const clock = testClock();
	const host = await startSteerHost(storeFile(), clock);
	onTestFinished(() => host.close());
	return { ...host, clock };
}

describe("a reply in a blocker thread", () => {
	it.each([
		["another lead", B],
		["the orchestrator", "orchestrator"],
	])("by %s that names nobody steers the raiser once for each new message", { timeout: TIMEOUT }, async (_case, by) => {
		const h = await open();
		const thread = await raise(h);
		await expectSteers(h, [], "of the blocker itself");
		await reply(h, by, thread, "first answer");
		await expectSteers(h, [line(A, thread)], "after the first answer");
		h.clock.advance(3_600_000);
		await expectSteers(h, [line(A, thread)], "an hour later");
		await reply(h, by, thread, "second answer");
		await expectSteers(h, [line(A, thread), line(A, thread)], "after the second answer");
	});

	it("by the raiser steers nobody", { timeout: TIMEOUT }, async () => {
		const h = await open();
		const thread = await raise(h);
		await reply(h, A, thread, "more facts");
		await reply(h, A, thread, "still open", ["/root"]);
		await expectSteers(h, []);
	});

	it("that also names the raiser steers it once", { timeout: TIMEOUT }, async () => {
		const h = await open();
		const thread = await raise(h);
		await reply(h, B, thread, "for you", [h.addresses[A]!]);
		await expectSteers(h, [line(A, thread)]);
	});

	it("that names a third lead steers that lead and the raiser", { timeout: TIMEOUT }, async () => {
		const h = await open();
		const thread = await raise(h);
		await reply(h, B, thread, "ask the third", [h.addresses[C]!]);
		await expectSteers(h, [line(A, thread), line(C, thread)]);
	});

	it("that names the orchestrator wakes the orchestrator and the raiser", { timeout: TIMEOUT }, async () => {
		const h = await open();
		const thread = await raise(h);
		await settle(h);
		await expectInputs(h, 1, "of the blocker");
		await reply(h, B, thread, "both of you", ["/root"]);
		await expectSteers(h, [line(A, thread)]);
		await expectInputs(h, 2, "of the blocker and of the reply");
	});

	it("counts against the 10 steers of the raiser in an hour", { timeout: 180_000 }, async () => {
		const h = await open();
		const thread = await raise(h);
		const sent = [];
		for (let i = 1; i <= 10; i++) {
			await reply(h, B, thread, `answer ${i}.`);
			sent.push(line(A, thread));
			await expectSteers(h, sent, `after answer ${i}`);
		}
		await reply(h, B, thread, "answer 11.");
		await expectSteers(h, sent, "over the cap");
		await h.call(B, { action: "post", new_channel_name: "findings", text: "a named post", agents_to_notify: [h.addresses[A]!] });
		await expectSteers(h, sent, "a post that names the raiser shares the cap");
		h.clock.advance(3_600_000);
		await expectSteers(h, sent, "a dropped steer must not come back");
		await reply(h, B, thread, "an hour later");
		await expectSteers(h, [...sent, line(A, thread)], "an hour later");
	});
});

describe("a reply in a blocker thread of a raiser that waits on the engineer", () => {
	it.each([
		["another lead", B, false],
		["the orchestrator", "orchestrator", false],
		["another lead that also names it", B, true],
	])("by %s opens one attention item and sends no steer", { timeout: TIMEOUT }, async (_case, by, names) => {
		const h: BlockerHost & Awaited<ReturnType<typeof openWaiting>> = await openWaiting();
		const thread = await raise(h);
		await h.stop(A, NEEDS_HUMAN);
		await reply(h, by, thread, "the answer", names ? [h.addresses[A]!] : undefined);
		await settle(h);
		for (let i = 0; i < 50 && (await h.items()).length === 0; i++) await pause(20);
		await settle(h);
		expect(h.steers).toEqual([]);
		expect((await h.items()).map(({ childId, verdict, ruleId, text }) => ({ childId, verdict, ruleId, text }))).toEqual([
			{ childId: A, verdict: "ASK", ruleId: "lead-waits-for-engineer", text: line(A, thread).text },
		]);
	});
});

describe("a reply in a thread that no blocker started", () => {
	it("steers only the leads that it names, also in the channel blockers", { timeout: TIMEOUT }, async () => {
		const h = await open();
		await h.call(A, { action: "post", new_channel_name: "blockers", text: "a plain post" });
		const thread = (await h.posts()).find((row) => row.text === "a plain post")!.threadId;
		await reply(h, B, thread, "no names");
		await reply(h, "orchestrator", thread, "no names either");
		await expectSteers(h, []);
		await reply(h, B, thread, "for the third", [h.addresses[C]!]);
		await expectSteers(h, [line(C, thread)]);
	});
});
