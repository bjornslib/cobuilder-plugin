import type { createBoard } from "@howaboua/pi-durable-board";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { runSeatCall } from "../team_lead_board/seat.ts";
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
			if (!fault.hang || !args[2].startsWith("lead-thread:")) return real.runSeatCall(...args);
			fault.reached++;
			const hung = Promise.withResolvers<void>();
			fault.release.push(hung.resolve);
			await hung.promise;
			return { ok: false as const, reason: FAULT };
		},
	};
});

beforeEach(() => {
	Object.assign(fault, { thread: false, post: false, hang: false, reached: 0, release: [], admitted: [] });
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
