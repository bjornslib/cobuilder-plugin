import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { runSeatCall } from "../team_lead_board/seat.ts";
import { openWaiting } from "../board_wake/held_item_scene.ts";
import { LEADS } from "../board_wake/steer_scene.ts";
import { NOT_WAITING } from "../board_wake/waiting_scene.ts";
import { leadThreadEntries } from "../conversation_view/lead_thread_entries.ts";
import { TOKEN } from "../test_support/secret_sharing_modules.ts";
import { CHILD, lastResponseOf, stopScene } from "../test_support/stop_first_scene.ts";

// openrig-borrowings slice 33: while a write of a lead thread does not end, the thread shows the post and says that it is behind, and
// when the write ends the thread is right again.

/** The setup of each lead thread hangs until it is released. */
const fault = vi.hoisted(() => ({ hang: false, release: [] as (() => void)[] }));

vi.mock("../team_lead_board/seat.ts", async (importOriginal) => {
	const real = await importOriginal<{ runSeatCall: typeof runSeatCall }>();
	return {
		...real,
		runSeatCall: async (...args: Parameters<typeof runSeatCall>) => {
			if (fault.hang && args[2].startsWith("lead-thread:")) await new Promise<void>((resolve) => fault.release.push(resolve));
			return real.runSeatCall(...args);
		},
	};
});

function releaseWrites() {
	fault.hang = false;
	for (const release of fault.release.splice(0)) release();
}

beforeEach(() => {
	fault.hang = false;
	fault.release = [];
	vi.spyOn(console, "error").mockImplementation(() => {});
});

function fakeTimers() {
	vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
	onTestFinished(() => {
		vi.useRealTimers();
		releaseWrites();
		vi.restoreAllMocks();
	});
}

/** The seconds of host time until `work` ends, and what it answers. */
async function ended<T>(work: Promise<T>): Promise<{ seconds: number; value: T }> {
	let done = false;
	const watched = work.finally(() => (done = true));
	watched.catch(() => {});
	let seconds = 0;
	for (; seconds < 120 && !done; seconds++) {
		await vi.advanceTimersByTimeAsync(1000);
		await pause(50);
	}
	expect(done, "ends although the write hangs").toBe(true);
	return { seconds, value: await watched };
}

type Host = Parameters<typeof leadThreadEntries>[0];
type Entry = { kind: string; text: string; behind?: string };

/** The entries of one lead thread once `done` holds for them, or what there is after 5 seconds of real time. */
async function thread(host: Host, childId: string, done: (entries: Entry[]) => boolean): Promise<Entry[]> {
	const read = async (): Promise<Entry[]> => (await leadThreadEntries(host)).get(childId) ?? [];
	let entries = await read();
	for (let i = 0; i < 100 && !done(entries); i++) {
		await pause(50);
		entries = await read();
	}
	return entries;
}

const [A] = LEADS;

async function restartedWaiting() {
	const first = await openWaiting();
	// The host read the newest stop of each lead, so the next host has no missed stop that opens a thread.
	for (const lead of LEADS) await first.stop(lead, NOT_WAITING);
	await first.close();
	return openWaiting({}, first.store, first.clock);
}

describe("a lead thread whose write does not end", () => {
	it("shows each steer once as behind with the cause, says so in the tool result, and is right again when the write ends", { timeout: 90_000 }, async () => {
		const h = await restartedWaiting();
		fault.hang = true;
		fakeTimers();
		const texts = ["Take the session store.", "Run the tests.", "Then stop."];
		for (const [at, text] of texts.entries()) {
			const sent = await ended(h.orchestratorSteer({ childId: A, text }));
			// Each later post of the thread has the same limit.
			expect(sent.seconds, `steer ${at + 1}`).toBeLessThan(45);
			expect(sent.value).toContain("Steer outcome: sent");
			expect(sent.value).toMatch(/behind/i);
		}
		expect(h.steers).toEqual(texts.map((text) => ({ childId: A, text })));
		// The stop of the first host is in the thread already.
		const steersOf = (entries: Awaited<ReturnType<typeof thread>>) => entries.filter((entry) => entry.kind !== "stop");
		const behind = steersOf(await thread(h.oversight, A, (entries) => steersOf(entries).length >= 3 && steersOf(entries).every((entry) => entry.behind !== undefined)));
		expect(behind.map((entry) => entry.text)).toEqual(texts);
		for (const entry of behind) expect(entry.behind).toMatch(/30 seconds/);

		vi.useRealTimers();
		releaseWrites();
		const right = steersOf(await thread(h.oversight, A, (entries) => entries.every((entry) => entry.behind === undefined)));
		await pause(300);
		expect(right.map((entry) => [entry.text, entry.behind])).toEqual(texts.map((text) => [text, undefined]));
		expect(steersOf(await thread(h.oversight, A, () => true))).toEqual(right);
		expect(await h.orchestratorSteer({ childId: A, text: "Now." })).not.toMatch(/behind/i);
	});

	it("shows a stop once as behind, with no secret in it or in the store, and once as posted when the write ends", { timeout: 90_000 }, async () => {
		const scene = stopScene("scripted", true);
		await (await scene.open()).close();
		const run = await scene.open();
		onTestFinished(() => run.close());
		fault.hang = true;
		fakeTimers();
		run.stop("m1", { mark: "one" });
		await run.arrived(1);
		await vi.advanceTimersByTimeAsync(31_000);
		const behind = await thread(run.host, CHILD, (entries) => entries.some((entry) => entry.behind !== undefined));
		expect(behind.map((entry) => entry.kind)).toEqual(["stop"]);
		expect(behind[0]!.text).toContain(lastResponseOf("m1"));
		expect(behind[0]!.behind).toMatch(/30 seconds/);
		expect(JSON.stringify(behind)).not.toContain(TOKEN);
		for (const name of readdirSync(dirname(scene.storeFile))) expect(readFileSync(join(dirname(scene.storeFile), name), "latin1"), name).not.toContain(TOKEN);

		vi.useRealTimers();
		releaseWrites();
		const right = await thread(run.host, CHILD, (entries) => entries.every((entry) => entry.behind === undefined));
		await pause(300);
		expect(right.map((entry) => [entry.kind, entry.behind])).toEqual([["stop", undefined]]);
		expect(await thread(run.host, CHILD, () => true)).toEqual(right);
	});
});
