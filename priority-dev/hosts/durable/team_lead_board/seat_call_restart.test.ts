import { spawn } from "node:child_process";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BridgeResult } from "./team_lead_board_contract.ts";
import { LEAD_A, LEAD_B, post, savedPosts, type SeatHost, startSeatHost, storeFile } from "./seat_scene.ts";

// Slice 12 of priority-dev-board: a host restart runs no call twice and reports it. A child process runs the live host
// and dies by SIGKILL; the test process then opens the same store with a new host.

const NOT_RUN = "not run: the host restarted";
const UNKNOWN = "outcome unknown: the host restarted during the call";
const TIMEOUT = 90_000;
const SCRIPT = join(import.meta.dirname, "killable_seat_host.ts");
// `core` imports its files with no extension. Vitest resolves that and plain Node does not, so the child adds ".ts" itself.
const RESOLVE_TS = `data:text/javascript,import{registerHooks}from"node:module";registerHooks({resolve(s,c,next){try{return next(s,c)}catch(e){if(s.startsWith("."))return next(s+".ts",c);throw e}}})`;

type Point = "before-commit" | "after-commit" | "queued";

/** A store whose host died by SIGKILL at the point, and the thread that the interrupted replies went to, and a second thread with no reply. */
async function killedAt(point: Point): Promise<{ store: string; threadId: string; untouchedId: string }> {
	const store = storeFile();
	const child = spawn(process.execPath, ["--import", RESOLVE_TS, SCRIPT, store, point], { stdio: ["ignore", "pipe", "pipe"], timeout: 60_000 });
	let output = "";
	child.stdout.on("data", (chunk: Buffer) => (output += chunk));
	child.stderr.on("data", (chunk: Buffer) => (output += chunk));
	const signal = await new Promise<NodeJS.Signals | null>((resolve) => child.once("close", (_code, ended) => resolve(ended)));
	expect(signal, output).toBe("SIGKILL");
	const threadId = /^THREAD (\S+)$/m.exec(output)?.[1];
	expect(threadId, output).toBeDefined();
	const untouchedId = /^UNTOUCHED (\S+)$/m.exec(output)?.[1];
	expect(untouchedId, output).toBeDefined();
	return { store, threadId: threadId!, untouchedId: untouchedId! };
}

/** A call that runs in the seat after the restart. An open turn of the earlier host would run before it. */
const nextCall = async (h: SeatHost, childId = LEAD_A) => {
	const result = await h.call(childId, { action: "help" });
	expect(result, "the restarted seat must run a new call").toMatchObject({ v: 1, ok: true });
	return result;
};

const notice = (requestId: string, threadId: string, outcome: string) => ({ request_id: requestId, action: "reply", thread_id: threadId, outcome });
const notices = (result: BridgeResult) => [...(result.pending_outcomes ?? [])].sort((a, b) => a.request_id.localeCompare(b.request_id));
const times = async (h: SeatHost, text: string) => (await savedPosts(h)).filter((saved) => saved.text === text).length;

describe("a host kill during a team lead's board call", () => {
	it("after the board commit: the post stays once, and the next call of the lead names it as outcome unknown", { timeout: TIMEOUT }, async () => {
		const { store, threadId, untouchedId } = await killedAt("after-commit");
		const h = await startSeatHost(store);
		const result = await nextCall(h);
		expect(notices(result)).toEqual([notice("first", threadId, UNKNOWN)]);
		expect(await times(h, "first")).toBe(1);

		// The mark of each thread that team-lead-8 saw survived the kill, so only the reply is unread.
		const readThread = async (id: string) => {
			const read = await h.call(LEAD_B, { action: "read_thread", thread_id: id });
			expect(read.pending_outcomes ?? [], "another lead gets no notice").toEqual([]);
			return read.ok ? read.text : read.reason;
		};
		expect(await readThread(untouchedId)).toContain(' unread="0"');
		expect(await readThread(threadId)).toContain(' unread="1"');
	});

	it("before the board commit: the call never posts, and the next call of the lead names it as outcome unknown", { timeout: TIMEOUT }, async () => {
		const { store, threadId } = await killedAt("before-commit");
		const h = await startSeatHost(store);
		const result = await nextCall(h);
		expect(await times(h, "first"), "the call must not run again").toBe(0);
		expect(notices(result)).toEqual([notice("first", threadId, UNKNOWN)]);
	});

	it("with a call queued behind it: neither call runs, and the queued one is named as not run", { timeout: TIMEOUT }, async () => {
		const { store, threadId } = await killedAt("queued");
		const h = await startSeatHost(store);
		const result = await nextCall(h);
		expect(await times(h, "first")).toBe(0);
		expect(await times(h, "second")).toBe(0);
		expect(notices(result)).toEqual([notice("first", threadId, UNKNOWN), notice("second", threadId, NOT_RUN)]);
	});

	it("repeats the notices until they are marked reported, also across restarts, and never after", { timeout: TIMEOUT }, async () => {
		const { store, threadId } = await killedAt("queued");
		const expected = [notice("first", threadId, UNKNOWN), notice("second", threadId, NOT_RUN)];
		const first = await startSeatHost(store);
		expect(notices(await nextCall(first))).toEqual(expected);
		await first.close();

		// The host ended before the response was written: each notice is still pending, once.
		const h = await startSeatHost(store);
		expect(notices(await nextCall(h))).toEqual(expected);
		await h.markLeadReported(LEAD_A, ["first"]);
		expect(notices(await nextCall(h))).toEqual([expected[1]]);
		await h.markLeadReported(LEAD_A, ["second"]);
		expect((await nextCall(h)).pending_outcomes ?? []).toEqual([]);
		await h.close();

		const again = await startSeatHost(store);
		expect((await nextCall(again)).pending_outcomes ?? []).toEqual([]);
	});

	it("names no call that failed while the host was up", { timeout: TIMEOUT }, async () => {
		const store = storeFile();
		const h = await startSeatHost(store);
		const { threadId } = await post(h, LEAD_A, "seed");
		const conversation = h.harness.conversation.bind(h.harness);
		h.harness.conversation = (async () => {
			h.harness.conversation = conversation;
			throw new Error("the seat is gone");
		}) as typeof conversation;
		await expect(reply(h, threadId, "failed")).rejects.toThrow("the seat is gone");
		await h.close();

		const again = await startSeatHost(store);
		expect((await nextCall(again)).pending_outcomes ?? []).toEqual([]);
	});

	it("adds the notices to a result that Board refuses, too", { timeout: TIMEOUT }, async () => {
		const { store, threadId } = await killedAt("before-commit");
		const h = await startSeatHost(store);
		const refused = await h.call(LEAD_A, { action: "reply", thread_id: "no-such-thread", text: "Lost." });
		expect(refused).toMatchObject({ v: 1, ok: false });
		expect(notices(refused)).toEqual([notice("first", threadId, UNKNOWN)]);
	});
});

/** Hold the next board call of a seat before it reaches its Durable conversation, until `release`. */
function holdNextSeatCall(h: SeatHost) {
	const gate = Promise.withResolvers<void>();
	const reached = Promise.withResolvers<void>();
	const conversation = h.harness.conversation.bind(h.harness);
	let held = false;
	h.harness.conversation = (async (...args: Parameters<typeof conversation>) => {
		if (!held && String(args[0]) !== String(h.orchestratorId)) {
			held = true;
			reached.resolve();
			await gate.promise;
		}
		return conversation(...args);
	}) as typeof conversation;
	return { reached: reached.promise, release: gate.resolve };
}

const reply = (h: SeatHost, threadId: string, text: string) => h.call(LEAD_A, { action: "reply", thread_id: threadId, text });
const within = (ms: number, work: Promise<BridgeResult>) =>
	Promise.race([work, new Promise<"no answer">((resolve) => setTimeout(resolve, ms, "no answer"))]);

describe("the answer budget of a team lead's board call", () => {
	afterEach(() => vi.useRealTimers());

	it("ends a held call at its budget; the queued one gets no answer until it starts, and then runs", { timeout: TIMEOUT }, async () => {
		const store = storeFile();
		const h = await startSeatHost(store, { boardBudgetMs: 2000 });
		const { threadId } = await post(h, LEAD_A, "seed");
		const hold = holdNextSeatCall(h);

		const held = within(5_000, reply(h, threadId, "held"));
		const queued = within(5_000, reply(h, threadId, "queued"));
		expect(await held).toEqual({ v: 1, ok: false, reason: expect.stringMatching(/^outcome unknown/) });
		expect(await queued, "its time in the queue does not count").toMatchObject({ v: 1, ok: true });
		expect(await times(h, "queued")).toBe(1);

		hold.release();
		await expect.poll(() => times(h, "held"), { timeout: 5000 }).toBe(1);
		// The held call stores its result just after its post.
		await new Promise((resolve) => setTimeout(resolve, 500));
		await h.close();

		const again = await startSeatHost(store);
		expect((await nextCall(again)).pending_outcomes ?? [], "a call that ran out of its budget is no interrupted call").toEqual([]);
		expect(await times(again, "queued")).toBe(1);
	});

	it("is 90 seconds when the host is given none", { timeout: TIMEOUT }, async () => {
		const h = await startSeatHost(storeFile());
		const { threadId } = await post(h, LEAD_A, "seed");
		const hold = holdNextSeatCall(h);
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		let answer: BridgeResult | undefined;
		const pending = reply(h, threadId, "held").then((result) => (answer = result));
		await hold.reached;

		await vi.advanceTimersByTimeAsync(89_000);
		expect(answer).toBeUndefined();
		await vi.advanceTimersByTimeAsync(2_000);
		const atBudget = answer;
		vi.useRealTimers();
		hold.release();
		await pending;
		expect(atBudget).toMatchObject({ v: 1, ok: false, reason: expect.stringMatching(/^outcome unknown/) });
	});
});
