import { describe, expect, it, vi } from "vitest";
import { testClock } from "../board_wake/wake_host.ts";
import { B, NAME_OF_B, NOT_WAITING, openWaiting, steer, type Waiting } from "../steer_delivery/by_name_scene.ts";
import { allEntries, type ThreadEntry, viewOf } from "../test_support/lead_view_scene.ts";
import { waitUntil } from "../test_support/transcript_reader.ts";

// openrig-borrowings slice 32: a team lead from before the lead threads keeps its earlier entries, once and in order.

// While `old.on`, the host writes what a host from before the lead threads wrote: no thread, no post, and no thread record.
const old = vi.hoisted(() => ({ on: false }));
vi.mock("../lead_threads/lead_threads.ts", async (original) => {
	const actual = await original<typeof import("../lead_threads/lead_threads.ts")>();
	return {
		...actual,
		leadThreads: (deps: Parameters<typeof actual.leadThreads>[0]) => {
			const threads = actual.leadThreads(deps);
			let host: Parameters<typeof threads.bind>[0];
			return {
				...threads,
				bind: (opened: Parameters<typeof threads.bind>[0]) => void threads.bind((host = opened)),
				// The old host made the board seat of a lead at its start, and no thread.
				open: async (childId: string) => (old.on ? void (await host.seats.open(childId)) : threads.open(childId)),
				postSteer: async (childId: string, text: string, steerId: string) => (old.on ? undefined : threads.postSteer(childId, text, steerId)),
				postStop: async (...args: Parameters<typeof threads.postStop>) => (old.on ? void (await args[2]) : threads.postStop(...args)),
			};
		},
	};
});

const TIMEOUT = 90_000;
const A = "team-lead-7";
/** The entries of the store documents. The others are the history that a person reads. */
const RECORDS = ["gate", "authorization", "attention"];

const history = (entries: ThreadEntry[]) => entries.filter((entry) => !RECORDS.includes(entry.kind));
const shape = ({ kind, tool, text, time }: ThreadEntry) => ({ kind, tool, text, time });
const holding = (entries: ThreadEntry[], text: string) => history(entries).filter((entry) => entry.text.includes(text));

/** A store of an old host: lead B stopped once and got two steers, one by name and one by id; lead A got one steer. */
async function oldStore() {
	old.on = true;
	const h = await openWaiting();
	await h.stop(B, NOT_WAITING);
	await steer(h, NAME_OF_B, "Old steer one.");
	await steer(h, A, "Old steer of the other lead.");
	await steer(h, B, "Old steer two.");
	await h.close();
	old.on = false;
	return h;
}

/** The next host start on the same store. */
const restart = (h: Waiting) => openWaiting({}, h.store, testClock(h.clock.now() + 60_000));

const entriesOfB = async (h: Waiting) => allEntries(await viewOf(h.oversight, h.store), B);

/** What the conversation of B showed before the lead threads: the inputs about B, and each steer call to B with its result. */
async function earlierEntriesOfB(h: Waiting) {
	const all = history(await allEntries(await viewOf(h.oversight, h.store), h.oversight.orchestratorId));
	const earlier = all.filter((entry, at) => {
		if (entry.kind === "input") return entry.text.includes(`childId="${B}"`);
		const call = entry.kind === "tool-result" ? all[at - 1] : entry;
		return call?.kind === "tool-call" && call.text.includes("Old steer") && !call.text.includes("other lead");
	});
	// The oracle must hold the stop and both steers with their results, or the test compares too little.
	expect(earlier.map((entry) => entry.kind)).toEqual(expect.arrayContaining(["input", "tool-call", "tool-result"]));
	expect(earlier.filter((entry) => entry.kind === "tool-call")).toHaveLength(2);
	expect(earlier.filter((entry) => entry.kind === "tool-result")).toHaveLength(2);
	return earlier.map(shape);
}

describe("a team lead from before the lead threads", () => {
	it("shows its earlier entries, once and in order, after the first and the second host start", { timeout: TIMEOUT }, async () => {
		const first = await restart(await oldStore());
		const earlier = await earlierEntriesOfB(first);
		const shown = await entriesOfB(first);
		expect(history(shown).map(shape)).toEqual(earlier);
		expect(shown.map((entry) => entry.n)).toEqual(shown.map((_, at) => at + 1));
		await first.close();

		const second = await restart(first);
		expect(await entriesOfB(second)).toEqual(shown);
	});

	it("keeps them above what comes after the upgrade, and shows each later entry once", { timeout: TIMEOUT }, async () => {
		const first = await restart(await oldStore());
		const earlier = await earlierEntriesOfB(first);
		await steer(first, NAME_OF_B, "New steer.");
		await first.stop(B, NOT_WAITING, "m2");
		const url = await viewOf(first.oversight, first.store);
		const shown = await waitUntil(async () => allEntries(url, B), (entries) => entries.some((entry) => entry.kind === "stop" && entry.reading?.state === "read"), 5000);

		expect(history(shown).slice(0, earlier.length).map(shape)).toEqual(earlier);
		expect(history(shown).slice(earlier.length).map(({ kind, text }) => [kind, text])).toEqual([
			["message", "New steer."],
			["stop", "I stopped."],
		]);
		expect(holding(shown, "New steer.")).toHaveLength(1);
		await first.close();

		const second = await restart(first);
		const again = await entriesOfB(second);
		expect(history(again).map(shape)).toEqual(history(shown).map(shape));
	});
});
