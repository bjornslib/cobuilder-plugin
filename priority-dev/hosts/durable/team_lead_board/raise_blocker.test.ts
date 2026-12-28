import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { ConversationId, Harness } from "@earendil-works/pi-durable";
import { openNodeSqliteStorage } from "@earendil-works/pi-durable/storage/sqlite/node";
import { readSavedThreads } from "@howaboua/pi-durable-board";
import { describe, expect, it, onTestFinished } from "vitest";
import { LEADS, startSteerHost } from "../board_wake/steer_scene.ts";
import { testClock } from "../board_wake/wake_host.ts";
import { blocks, expectInputs, stillInputs, storeFile } from "../board_wake/wake_scene.ts";
import { exportOf } from "../test_support/host_modules.ts";
import { TOKEN } from "../test_support/secret_sharing_modules.ts";
import type { BoardArgs } from "./team_lead_board_contract.ts";

// Slice 28 of priority-dev-board: a team lead raises a blocker with one call. Real Durable and real Board. A lead's `raise_blocker`
// reaches the host as the board call `{ action: "raise_blocker", to?, problem, tried, need }`.

const TIMEOUT = 90_000;
const [A, B] = LEADS;
const FIELDS = { problem: "PROBLEM-the queue drops an item", tried: "TRIED-a lock around the reader", need: "NEED-the retry rule" };
const blocker = (more: Record<string, unknown> = {}): BoardArgs => ({ action: "raise_blocker", ...FIELDS, ...more });

/** The pinned seam of team_lead_board/blocker_threads.ts: the id of the team lead that raised the thread, or undefined. */
type BlockerRaiser = (harness: Harness, threadId: string) => Promise<string | undefined>;

async function open() {
	const store = storeFile();
	const clock = testClock();
	const host = await startSteerHost(store, clock);
	onTestFinished(() => host.close());
	const threads = async () => {
		const storage = await openNodeSqliteStorage(store);
		const all = await readSavedThreads(storage, Number(host.orchestratorId) as ConversationId, BACKGROUND_CONTEXT);
		await storage.close(BACKGROUND_CONTEXT);
		return all;
	};
	/** A `raise_blocker` call that the host must accept. */
	const raise = (childId: string, args: BoardArgs) => expect(host.call(childId, args)).resolves.toEqual(expect.any(String));
	/** What the lead reads for one call, also a refused one. */
	const said = (childId: string, args: BoardArgs) => host.call(childId, args).catch((error: Error) => error.message);
	/** The member names by board address, as the board action `members` gives them. */
	const names = async () => {
		const answer = await host.call(A, { action: "members" });
		const { members } = JSON.parse(JSON.parse(/\n(.*)\n/.exec(answer)![1]!) as string) as { members: { name: string; address: string }[] };
		return new Map(members.map((member) => [member.address, member.name]));
	};
	return { ...host, clock, threads, raise, said, names };
}

describe("raise_blocker of a team lead", () => {
	it.each([
		["no `to`", {}],
		["an empty `to`", { to: "" }],
		["`to` orchestrator", { to: "orchestrator" }],
	])("with %s writes one thread in blockers and wakes the orchestrator only", { timeout: TIMEOUT }, async (_case, more) => {
		const h = await open();
		await h.raise(A, blocker(more));
		const all = await h.threads();
		expect(all.map((thread) => ({ channel: thread.channel, posts: thread.posts.length }))).toEqual([{ channel: "blockers", posts: 1 }]);
		for (const field of Object.values(FIELDS)) expect(all[0]!.posts[0]!.text).toContain(field);
		h.clock.advance(5000);
		const [input] = await expectInputs(h, 1);
		expect(blocks(input!).map(({ author, thread }) => ({ author, thread }))).toEqual([{ author: A, thread: all[0]!.threadId }]);
		expect(h.steers, "no team lead was named").toEqual([]);
	});

	it("with the name of a team lead wakes that lead only", { timeout: TIMEOUT }, async () => {
		const h = await open();
		await h.raise(A, blocker({ to: (await h.names()).get(h.addresses[B]!)! }));
		const all = await h.threads();
		expect(all.map((thread) => thread.channel)).toEqual(["blockers"]);
		h.clock.advance(5000);
		await stillInputs(h, 0, "of the orchestrator, which was not named");
		expect(h.steers).toEqual([{ childId: B, text: `Read board thread ${all[0]!.threadId}` }]);
	});

	it("with an unknown `to` writes nothing, wakes no one, and answers the member list", { timeout: TIMEOUT }, async () => {
		const h = await open();
		const members = [...(await h.names()).values()];
		const answer = await h.said(A, blocker({ to: "nobody-here" }));
		for (const name of members) expect(answer).toContain(name);
		expect(await h.threads()).toEqual([]);
		h.clock.advance(5000);
		await stillInputs(h, 0);
		expect(h.steers).toEqual([]);
	});

	it("opens a new thread for each call, and records the lead that raised each one", { timeout: TIMEOUT }, async () => {
		const h = await open();
		await h.raise(A, blocker({ problem: "first blocker" }));
		await h.raise(B, blocker({ problem: "second blocker" }));
		await h.call(A, { action: "post", channel_name: "blockers", text: "a plain post" });
		const all = await h.threads();
		expect(all.map((thread) => thread.channel)).toEqual(["blockers", "blockers", "blockers"]);
		const threadOf = (text: string) => all.find((thread) => thread.posts[0]!.text.includes(text))!.threadId;
		const raiser = await exportOf<BlockerRaiser>("../team_lead_board/blocker_threads.ts", "blockerRaiser");
		expect(await raiser(h.harness, threadOf("first blocker"))).toBe(A);
		expect(await raiser(h.harness, threadOf("second blocker"))).toBe(B);
		expect(await raiser(h.harness, threadOf("a plain post")), "a post of `board` raises nothing").toBeUndefined();
	});

	it("counts once against the board calls of a minute, and a refused one writes nothing", { timeout: TIMEOUT }, async () => {
		const h = await open();
		h.clock.advance(60_000);
		for (let i = 0; i < 29; i++) await h.call(A, { action: "members" });
		await h.raise(A, blocker());
		await expect(h.call(A, blocker())).rejects.toThrow("rate limited");
		expect(await h.threads()).toHaveLength(1);
		h.clock.advance(60_000);
		await h.raise(A, blocker());
		expect(await h.threads()).toHaveLength(2);
	});

	it("holds the post to 8000 characters, all fields together", { timeout: TIMEOUT }, async () => {
		const h = await open();
		const long = "x".repeat(3000);
		await expect(h.call(A, blocker({ problem: long, tried: long, need: long }))).rejects.toThrow("8000");
		expect(await h.threads()).toEqual([]);
	});

	it("writes no secret value into the thread", { timeout: TIMEOUT }, async () => {
		const h = await open();
		await h.raise(A, blocker({ tried: `the token ${TOKEN}` }));
		const all = await h.threads();
		expect(all).toHaveLength(1);
		expect(all[0]!.posts[0]!.text).not.toContain(TOKEN);
	});
});
