import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { context, textsOf } from "../test_support/transcript_reader.ts";
import { boardCall, boardState, familyMember, type Host, looseConversation, makeStore, orchestratorCall, seedThread, startHost, submitText } from "./board_scene.ts";

// Slice 5 of priority-dev-board: the orchestrator of the live host reads the board with its own `board` tool and cannot write through it.

const POST = "The parser accepts the new format.";

let dir: string;
let storeFile: string;
const open: Harness[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "orchestrator-board-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const harness of open.splice(0)) await harness.close(context);
	await rm(dir, { recursive: true, force: true });
});

async function openHost(): Promise<Host> {
	const host = await startHost(storeFile);
	open.push(host.harness);
	return host;
}

// The fields of Board's help for the actions that the orchestrator has. A model can pass only what the schema names.
const READ_FIELDS = ["action", "channel_name", "thread_id", "message_id", "query", "author", "after_message_id", "board_id", "target_agent", "full", "sort", "recent_first", "limit", "cursor", "max_chars_per_post", "offset_chars", "limit_chars"];

describe("the orchestrator reads the board", () => {
	it("is offered a board tool that declares the fields of its actions", async () => {
		const host = await openHost();
		await orchestratorCall(host, { action: "help" });
		const { properties } = host.schemas.get("board") as { properties: Record<string, unknown> };
		expect(Object.keys(properties)).toEqual(expect.arrayContaining(READ_FIELDS));
	});

	it("lists the threads of a channel and reads one thread", async () => {
		const host = await openHost();
		const { threadId } = await seedThread(host.harness, host.orchestratorId);
		const listed = await orchestratorCall(host, { action: "list_threads", channel_name: "findings" });
		expect(listed.isError, listed.text).toBe(false);
		expect(listed.text).toContain(threadId);
		const thread = await orchestratorCall(host, { action: "read_thread", thread_id: threadId });
		expect(thread.isError, thread.text).toBe(false);
		expect(thread.text).toContain(POST);
	});
});

type Seeded = { threadId: string; loose: number; attached: number };

/** A thread, a conversation outside the board, and one that the root attached, so each write action has a real target. */
const seedTargets = () =>
	makeStore<Seeded>(storeFile, "board", async (harness, rootId) => {
		const { threadId } = await seedThread(harness, rootId);
		const loose = await looseConversation(harness);
		const attached = await looseConversation(harness);
		const result = await boardCall(harness, rootId, { action: "attach", target: String(attached) });
		if (result.isError) throw new Error(result.text);
		return { threadId, loose, attached, rootId };
	});

const WRITES: [string, (s: Seeded) => Record<string, unknown>][] = [
	["post", () => ({ channel_name: "findings", text: "Written by the native tool" })],
	["reply", (s) => ({ thread_id: s.threadId, text: "Written by the native tool" })],
	["set_status", (s) => ({ thread_id: s.threadId, status: "completed", comment: "done" })],
	["create_channel", () => ({ channel_name: "extra" })],
	["attach", (s) => ({ target: String(s.loose) })],
	["detach", (s) => ({ target: String(s.attached) })],
];

describe("the orchestrator cannot write through its board tool", () => {
	it.each(WRITES)("refuses %s, names board_post, and changes nothing", async (action, argsOf) => {
		const seeded = await seedTargets();
		const host = await openHost();
		const members = [seeded.loose, seeded.attached] as never[];
		const before = await boardState(host, members);
		const result = await orchestratorCall(host, { action, ...argsOf(seeded) });
		expect(await boardState(host, members), `${action} must change nothing`).toEqual(before);
		expect(result.isError, result.text).toBe(true);
		expect(result.text).toContain("board_post");
	});
});

describe("subscriptions of the orchestrator", () => {
	it("refuses subscribe and unsubscribe for another target_agent", async () => {
		const host = await openHost();
		const { threadId } = await seedThread(host.harness, host.orchestratorId);
		await orchestratorCall(host, { action: "help" });
		const other = await familyMember(host);
		for (const action of ["subscribe", "unsubscribe"]) {
			for (const where of [{ channel_name: "findings" }, { thread_id: threadId }]) {
				const result = await orchestratorCall(host, { action, ...where, target_agent: other.address });
				expect(result.isError, `${action} for ${other.address}: ${result.text}`).toBe(true);
			}
		}
	});

	it("subscribes and unsubscribes itself without a target_agent", async () => {
		const host = await openHost();
		const { threadId } = await seedThread(host.harness, host.orchestratorId);
		for (const [action, enabled] of [["subscribe", true], ["unsubscribe", false]] as const) {
			const result = await orchestratorCall(host, { action, thread_id: threadId });
			expect(result.isError, result.text).toBe(false);
			expect(result.details).toMatchObject({ target_agent: "/root", enabled });
		}
	});

	it("subscribes and unsubscribes itself by its own address as target_agent", async () => {
		const host = await openHost();
		const { threadId } = await seedThread(host.harness, host.orchestratorId);
		for (const [action, enabled] of [["subscribe", true], ["unsubscribe", false]] as const) {
			const result = await orchestratorCall(host, { action, thread_id: threadId, target_agent: "/root" });
			expect(result.isError, result.text).toBe(false);
			expect(result.details).toMatchObject({ target_agent: "/root", enabled });
		}
	});
});

describe("a store made before the orchestrator had the board", () => {
	it("gets the tool when the host restarts, and keeps the conversation", async () => {
		const { rootId } = await makeStore(storeFile, "none", async (harness, id) => {
			await submitText(harness, id, "Remember the build check");
			return {};
		});
		const host = await openHost();
		expect(host.orchestratorId).toBe(rootId);
		const { threadId } = await seedThread(host.harness, host.orchestratorId);
		const thread = await orchestratorCall(host, { action: "read_thread", thread_id: threadId });
		expect(thread.isError, thread.text).toBe(false);
		expect(thread.text).toContain(POST);
		expect(await textsOf(host.harness, host.orchestratorId, "user")).toContain("Remember the build check");
	});
});
