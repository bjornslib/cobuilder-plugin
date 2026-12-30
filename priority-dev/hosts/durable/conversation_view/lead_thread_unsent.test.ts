import { describe, expect, it } from "vitest";
import { testClock } from "../board_wake/wake_host.ts";
import { pressItem } from "../engineer_channels/engineer_press.ts";
import { B, NAME_OF_B, openWaiting, setReplyRule, steer, type Waiting } from "../steer_delivery/by_name_scene.ts";
import { allEntries, threadEntries, threadOf, viewOf } from "../test_support/lead_view_scene.ts";

// openrig-borrowings slice 32: a steer that did not reach its lead shows in the thread as `state: "not sent"`. A sent one holds no `state`.

const TIMEOUT = 90_000;

const rowOf = (entry: object) => entry as { text: string; state?: string };
const thread = async (h: Waiting, count: number) =>
	(await threadOf(await viewOf(h.oversight, h.store), B, count)).map((entry) => [entry.kind, rowOf(entry).text, rowOf(entry).state]);

const FAULTS: [string, (h: Waiting) => void][] = [
	["does not start", (h) => (h.route.stopped.add(B), void (h.route.restartFails = true))],
	["refuses it", (h) => void (h.route.answer = "refused")],
	["gets no send because the route fails", (h) => void (h.route.answer = "fails")],
];

const heal = (h: Waiting) => {
	h.route.restartFails = false;
	h.route.answer = "queued";
};

describe("a steer that did not reach its lead", () => {
	it.each(FAULTS)("shows as not sent when the lead %s, also after two host starts", { timeout: TIMEOUT }, async (_name, fault) => {
		const h = await openWaiting();
		await steer(h, NAME_OF_B, "Sent before.");
		fault(h);
		await steer(h, NAME_OF_B, "Run the tests.");
		const expected = [
			["message", "Sent before.", undefined],
			["message", "Run the tests.", "not sent"],
		];
		expect(await thread(h, 2)).toEqual(expected);
		const authorizations = (await allEntries(await viewOf(h.oversight, h.store), B)).filter((entry) => entry.kind === "authorization");
		expect(authorizations.map((entry) => entry.text.split(", ").at(-1))).toEqual(["sent", "pending"]);

		let last = h;
		for (let start = 0; start < 2; start++) {
			await last.close();
			last = await openWaiting({}, h.store, testClock(last.clock.now() + 60_000));
			expect(await thread(last, 2), `after host start ${start + 1}`).toEqual(expected);
		}
	});

	it("stays not sent after the same text goes to the lead in a later steer", { timeout: TIMEOUT }, async () => {
		const h = await openWaiting();
		h.route.stopped.add(B);
		h.route.restartFails = true;
		await steer(h, NAME_OF_B, "Run the tests.");
		heal(h);
		await steer(h, NAME_OF_B, "Run the tests.");
		expect(h.steers).toEqual([{ childId: B, text: "Run the tests." }]);
		expect(await thread(h, 2)).toEqual([
			["message", "Run the tests.", "not sent"],
			["message", "Run the tests.", undefined],
		]);
	});

	it("shows a long steer of several board posts as one message that was not sent", { timeout: TIMEOUT }, async () => {
		const long = `Long ${"abcdefg ".repeat(10_000)}end.`;
		const h = await openWaiting();
		h.route.answer = "fails";
		await steer(h, NAME_OF_B, long);
		const rows = threadEntries(await allEntries(await viewOf(h.oversight, h.store), B)).map(rowOf);
		expect(rows.map((row) => [row.text.length, row.state])).toEqual([[long.length, "not sent"]]);
	});

	it("never shows as sent while its lead still starts, and shows as sent once it went", { timeout: TIMEOUT }, async () => {
		const h = await openWaiting();
		h.route.stopped.add(B);
		const start = Promise.withResolvers<void>();
		h.route.restartGate = start.promise;
		const sending = steer(h, NAME_OF_B, "Start on the parser.");
		try {
			expect(await thread(h, 1)).toEqual([["message", "Start on the parser.", "not sent"]]);
			expect(h.steers).toEqual([]);
		} finally {
			start.resolve();
			await sending;
		}
		expect(await thread(h, 1)).toEqual([["message", "Start on the parser.", undefined]]);
	});

	it("shows an allowed steer as not sent while the start fails, and once as sent after a later Allow", { timeout: TIMEOUT }, async () => {
		const h = await openWaiting();
		h.route.stopped.add(B);
		h.route.restartFails = true;
		setReplyRule(h.store, "ASK");
		await steer(h, NAME_OF_B, "Rebase on main.");
		const hash = String((await h.items())[0]?.actionHash);
		expect(await pressItem(h.oversight, hash, "allow")).toBe("error");
		expect(await thread(h, 1)).toEqual([["message", "Rebase on main.", "not sent"]]);
		heal(h);
		expect(await pressItem(h.oversight, hash, "allow")).toBe("sent");
		expect(await thread(h, 1)).toEqual([["message", "Rebase on main.", undefined]]);
	});
});
