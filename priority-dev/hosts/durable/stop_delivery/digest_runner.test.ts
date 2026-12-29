// Slice 5, E0: the digest of a lead runs while the lead works and at each stop, one run at a time for each lead.
//
// Contract:
//   digestRunner({ length(file), advance(file) }) gives { grown(childId, file), stopped(childId, file) }.
//   `length` is the number of characters of the session file, and `advance` is one run of the rolling digest.
//   `grown` starts a run when the file holds DIGEST_STEP_CHARS characters more than at the start of the last run.
//   `stopped` starts a run at each stop, however little is new. While a run of a lead works, new text waits for the next run.
import { setImmediate } from "node:timers/promises";
import { describe, expect, it } from "vitest";

type Runner = { grown(childId: string, file: string): Promise<unknown>; stopped(childId: string, file: string): Promise<unknown> };
type Module = { DIGEST_STEP_CHARS: number; digestRunner(deps: { length(file: string): Promise<number>; advance(file: string): Promise<void> }): Runner };

const MODULE = "./digest_runner.ts";

/** A runner over session files that the test sizes, with runs that the test ends. */
async function scene() {
	// A dynamic import: a static one fails the whole file, not an assertion, while the module does not exist.
	const loaded = (await import(MODULE).catch(() => undefined)) as Module | undefined;
	expect(loaded, "stop_delivery/digest_runner.ts loads").toBeDefined();
	const sizes = new Map<string, number>();
	const started: string[] = [];
	const open: { file: string; end(error?: Error): void }[] = [];
	const runner = loaded!.digestRunner({
		length: async (file) => sizes.get(file) ?? 0,
		advance: (file) => {
			started.push(file);
			const { promise, resolve, reject } = Promise.withResolvers<void>();
			open.push({ file, end: (error) => (error ? reject(error) : resolve()) });
			return promise;
		},
	});
	/** Let every promise that can go on do so. */
	const settle = async () => {
		for (let i = 0; i < 5; i++) await setImmediate();
	};
	const call = async (kind: "grown" | "stopped", childId: string) => {
		void runner[kind](childId, `/s/${childId}.jsonl`).catch(() => {});
		await settle();
	};
	return {
		step: loaded!.DIGEST_STEP_CHARS,
		started,
		async grown(childId: string, size: number) {
			sizes.set(`/s/${childId}.jsonl`, size);
			await call("grown", childId);
		},
		async stopped(childId: string, size: number) {
			sizes.set(`/s/${childId}.jsonl`, size);
			await call("stopped", childId);
		},
		/** End each run that works now. */
		async end(error?: Error) {
			for (const run of open.splice(0)) run.end(error);
			await settle();
		},
	};
}

const A = "/s/a.jsonl";

describe("when the digest of a lead runs", () => {
	it("starts at 40,000 new characters, and not before", async () => {
		const s = await scene();
		expect(s.step).toBe(40_000);
		await s.grown("a", 39_999);
		expect(s.started).toEqual([]);
		await s.grown("a", 40_000);
		expect(s.started).toEqual([A]);
	});

	it("counts the new characters from the last run", async () => {
		const s = await scene();
		await s.grown("a", 50_000);
		await s.end();
		await s.grown("a", 89_999);
		expect(s.started).toHaveLength(1);
		await s.grown("a", 90_000);
		expect(s.started).toHaveLength(2);
	});

	it("starts at each stop, however little is new", async () => {
		const s = await scene();
		await s.stopped("a", 100);
		await s.end();
		await s.stopped("a", 101);
		expect(s.started).toEqual([A, A]);
	});
});

describe("one run at a time for each lead", () => {
	it("starts no second run while one works, and the next one covers the new text", async () => {
		const s = await scene();
		await s.grown("a", 40_000);
		await s.grown("a", 80_000);
		await s.grown("a", 120_000);
		expect(s.started).toEqual([A]);
		await s.end();
		await s.grown("a", 120_000);
		expect(s.started).toEqual([A, A]);
	});

	it("runs once more after the run that works when the lead stops during it", async () => {
		const s = await scene();
		await s.grown("a", 40_000);
		await s.stopped("a", 40_100);
		await s.stopped("a", 40_200);
		expect(s.started).toEqual([A]);
		await s.end();
		expect(s.started, "the text of the stop is in no run").toEqual([A, A]);
		await s.end();
		expect(s.started).toHaveLength(2);
	});

	it("does not hold the run of another lead", async () => {
		const s = await scene();
		await s.grown("a", 40_000);
		await s.stopped("b", 10);
		expect(s.started).toEqual([A, "/s/b.jsonl"]);
	});

	it("goes on after a run that failed", async () => {
		const s = await scene();
		await s.stopped("a", 10);
		await s.end(new Error("the machine of the team leads is gone"));
		await s.stopped("a", 20);
		expect(s.started).toEqual([A, A]);
	});
});
