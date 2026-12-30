import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import type { createBoard } from "@howaboua/pi-durable-board";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { runSeatCall } from "../team_lead_board/seat.ts";
import { openWaiting } from "../board_wake/held_item_scene.ts";
import { LEADS } from "../board_wake/steer_scene.ts";
import { NOT_WAITING } from "../board_wake/waiting_scene.ts";
import { leadThreadEntries } from "../conversation_view/lead_thread_entries.ts";
import { TOKEN, TOKEN_NAME } from "../test_support/secret_sharing_modules.ts";
import { CHILD, lastResponseOf, stopScene } from "../test_support/stop_first_scene.ts";

// openrig-borrowings slice 2 (ADR-0065): every stop reaches the orchestrator, whatever becomes of its post in the lead thread.

const TIMEOUT = 30_000;
const FAULT = "injected lead thread fault";

/** What goes wrong on the way of a stop into the lead thread, and what each attempt found. */
const fault = vi.hoisted(() => ({
	thread: false,
	post: false,
	/** The seat call that sets the thread up never ends. */
	hang: false,
	reached: 0,
	/** The post of a stop response alone is refused, with this error text. */
	refuseStop: "",
	/** The one team lead whose thread setup hangs. Empty: each one. */
	hangLead: "",
	release: [] as (() => void)[],
	/** For each stop post: whether the store held the input of its stop at that moment. */
	admitted: [] as boolean[],
	stopIds: (): string[] => [],
}));

vi.mock("@howaboua/pi-durable-board", async (importOriginal) => {
	const real = await importOriginal<{ createBoard: typeof createBoard }>();
	const failOn = (broken: boolean) => {
		if (!broken) return;
		fault.reached++;
		throw new Error(FAULT);
	};
	return {
		...real,
		createBoard: (...options: Parameters<typeof createBoard>) => {
			const board = real.createBoard(...options);
			return {
				...board,
				ensureThread: async (...args: Parameters<typeof board.ensureThread>) => {
					failOn(fault.thread);
					return board.ensureThread(...args);
				},
				post: async (...args: Parameters<typeof board.post>) => {
					const { requestId } = args[1];
					if (requestId.startsWith("stop:")) fault.admitted.push(fault.stopIds().includes(requestId));
					failOn(fault.post);
					if (fault.refuseStop !== "" && args[1].text.includes("Last response of")) {
						fault.reached++;
						throw new Error(fault.refuseStop);
					}
					return board.post(...args);
				},
			};
		},
	};
});

vi.mock("../team_lead_board/seat.ts", async (importOriginal) => {
	const real = await importOriginal<{ runSeatCall: typeof runSeatCall }>();
	return {
		...real,
		runSeatCall: async (...args: Parameters<typeof runSeatCall>) => {
			if (!fault.hang || !args[2].startsWith(`lead-thread:${fault.hangLead}`)) return real.runSeatCall(...args);
			fault.reached++;
			const hung = Promise.withResolvers<void>();
			fault.release.push(hung.resolve);
			await hung.promise;
			// A test that lets the write end late gets the real answer.
			return fault.hangLead === "" ? { ok: false as const, reason: FAULT } : real.runSeatCall(...args);
		},
	};
});

beforeEach(() => {
	Object.assign(fault, { thread: false, post: false, hang: false, reached: 0, release: [], admitted: [], refuseStop: "", hangLead: "" });
});

async function openScene() {
	const scene = stopScene();
	fault.stopIds = () => [];
	const open = async () => {
		const run = await scene.open();
		onTestFinished(async () => {
			for (const release of fault.release) release();
			await run.close();
		});
		fault.stopIds = run.stopIds;
		return run;
	};
	return { open, first: await open() };
}

/** What a scene run is used for here. */
type Run = {
	stop(leafId: string, read: { mark: string }): void;
	arrived(count: number): Promise<string[]>;
	readState(state: "read"): Promise<unknown>;
	idle(): Promise<unknown>;
	inputs(): Promise<string[]>;
};

/** A host that has to set the lead thread up again, which it does after a restart. */
async function restarted({ open, first }: Awaited<ReturnType<typeof openScene>>) {
	await first.close();
	return open();
}

const inputsWith = async (run: Run, leafId: string) => (await run.inputs()).filter((text) => text.includes(lastResponseOf(leafId)));

async function expectGivenOnceAndReported(run: Run, errors: { mock: { calls: unknown[][] } }) {
	run.stop("m1", { mark: "one" });
	expect(await run.arrived(1)).toHaveLength(1);
	await run.readState("read");
	await run.idle();
	expect(fault.reached, "the fault was hit").toBeGreaterThan(0);
	expect(await inputsWith(run, "m1")).toHaveLength(1);
	const reported = errors.mock.calls.map((call) => call.map(String).join(" "));
	expect(reported.filter((line) => line.includes(FAULT) && line.includes(CHILD)), reported.join("\n")).not.toHaveLength(0);
}

function watchErrors() {
	const errors = vi.spyOn(console, "error").mockImplementation(() => {});
	onTestFinished(() => errors.mockRestore());
	return errors;
}

describe("a stop whose post in the lead thread goes wrong", () => {
	it("is given to the orchestrator once, and the failure is reported, when the board refuses the post", { timeout: TIMEOUT }, async () => {
		const errors = watchErrors();
		const { first } = await openScene();
		fault.post = true;
		await expectGivenOnceAndReported(first, errors);
	});

	it("is given to the orchestrator once, and the failure is reported, when the lead thread cannot be made", { timeout: TIMEOUT }, async () => {
		const errors = watchErrors();
		const scene = await openScene();
		const run = await restarted(scene);
		fault.thread = true;
		await expectGivenOnceAndReported(run, errors);
	});

	it("still reaches the orchestrator, as does the next stop, while the post hangs", { timeout: TIMEOUT }, async () => {
		const scene = await openScene();
		const run = await restarted(scene);
		fault.hang = true;
		run.stop("m1", { mark: "one" });
		// Both stops share one session file, so the first is read before the second rewrites it.
		await run.arrived(1);
		run.stop("m2", { mark: "two" });
		expect(await run.arrived(2)).toHaveLength(2);
		await run.idle();
		expect(fault.reached, "the fault was hit").toBeGreaterThan(0);
		expect(await inputsWith(run, "m1")).toHaveLength(1);
		expect(await inputsWith(run, "m2")).toHaveLength(1);
	});

	it("is posted in the lead thread only after its input was admitted to the orchestrator", { timeout: TIMEOUT }, async () => {
		const { first } = await openScene();
		first.stop("m1", { mark: "one" });
		await first.readState("read");
		await first.idle();
		expect(fault.admitted).toEqual([true]);
	});
});

/** The entries of the lead thread once one of them says `part`, or what there is after 5 seconds. */
async function threadWith(host: Parameters<typeof leadThreadEntries>[0], part: string) {
	const read = async () => (await leadThreadEntries(host)).get(CHILD) ?? [];
	let entries = await read();
	for (let i = 0; i < 200 && !JSON.stringify(entries).includes(part); i++) {
		await pause(25);
		entries = await read();
	}
	return entries;
}

type Scene = ReturnType<typeof stopScene>;

async function openRunOf(scene: Scene) {
	const run = await scene.open();
	onTestFinished(() => run.close());
	return run;
}

/** Breaks the post of the next stop, on a host run that already runs. */
const UNPOSTED: [string, () => void][] = [
	["the board refuses the post", () => void (fault.refuseStop = `${FAULT}: bad key ${TOKEN}`)],
	["the thread cannot be set up again after a restart", () => void (fault.thread = true)],
];

describe("a stop that could not be posted in the lead thread", () => {
	it.each(UNPOSTED)("shows in the thread once with its cause and no secret, also after a restart, when %s", { timeout: TIMEOUT }, async (_name, breakPost) => {
		watchErrors();
		const scene = stopScene("scripted", true);
		await (await openRunOf(scene)).close();
		const run = await openRunOf(scene);
		breakPost();
		run.stop("m1", { mark: "one" });
		const thread = await threadWith(run.host, FAULT);
		expect(fault.reached, "the fault was hit").toBeGreaterThan(0);
		expect(thread.map((entry) => entry.kind), JSON.stringify(thread)).toEqual(["stop"]);
		expect(JSON.stringify(thread)).toContain(FAULT);
		expect(JSON.stringify(thread)).not.toContain(TOKEN);
		if (fault.refuseStop !== "") expect(JSON.stringify(thread)).toContain(`[secret:${TOKEN_NAME}]`);
		await run.readState("read");
		await run.idle();
		await run.close();
		for (const name of readdirSync(dirname(scene.storeFile))) expect(readFileSync(join(dirname(scene.storeFile), name), "latin1"), name).not.toContain(TOKEN);

		Object.assign(fault, { thread: false, refuseStop: "" });
		const next = await openRunOf(scene);
		const kept = await threadWith(next.host, FAULT);
		expect(kept.filter((entry) => JSON.stringify(entry).includes(FAULT)), JSON.stringify(kept)).toHaveLength(1);
	});
});

/** `work` ends, though a write never does: each timer of the host up to two minutes is let run. */
async function ended<T>(work: Promise<T>, what: string): Promise<T> {
	let done = false;
	const watched = work.finally(() => (done = true));
	watched.catch(() => {});
	for (let i = 0; i < 120 && !done; i++) {
		await vi.advanceTimersByTimeAsync(1000);
		await pause(50);
	}
	expect(done, what).toBe(true);
	return watched;
}

const [A, B] = LEADS;

describe("a write of one lead thread that never ends", () => {
	it("holds no later steer, of that lead or of another, and the thread gets each post once when the write ends", { timeout: 90_000 }, async () => {
		watchErrors();
		const first = await openWaiting();
		// The host read the newest stop of each lead, so the next host has no missed stop that opens a thread.
		for (const lead of LEADS) await first.stop(lead, NOT_WAITING);
		await first.close();
		const h = await openWaiting({}, first.store, first.clock);
		Object.assign(fault, { hang: true, hangLead: A });
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
		onTestFinished(() => {
			vi.useRealTimers();
			fault.hang = false;
			for (const release of fault.release) release();
		});
		// The post of this stop takes the first place in the thread of lead A, and never ends.
		await ended(h.stop(A, NOT_WAITING), "the stop of lead A");
		const sends = [
			[A, "Take the session store."],
			[B, "Keep the old schema."],
			[A, "Run the tests."],
		] as const;
		for (const [childId, text] of sends) expect(await ended(h.orchestratorSteer({ childId, text }), `the steer "${text}"`)).toContain("Steer outcome: sent");
		expect(h.steers).toEqual(sends.map(([childId, text]) => ({ childId, text })));
		expect(fault.reached, "the write hung").toBeGreaterThan(0);

		vi.useRealTimers();
		fault.hang = false;
		for (const release of fault.release) release();
		const texts = [...sends.map(([, text]) => text), "I stopped."];
		const counts = async () => {
			const posts = await h.posts();
			return texts.map((text) => posts.filter((post) => post.text.includes(text)).length);
		};
		let found = await counts();
		for (let i = 0; i < 100 && found.some((count) => count < 1); i++) {
			await pause(50);
			found = await counts();
		}
		await pause(300);
		// The fixture gives each lead one session id, so all their stops are one stop here.
		expect(await counts(), texts.join(" | ")).toEqual(texts.map(() => 1));
	});
});
