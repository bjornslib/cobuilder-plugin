import { afterEach, describe, expect, it } from "vitest";
import {
	ALPHA_TEXT,
	asOrchestrator,
	BETA_TEXT,
	closeAll,
	quotedField,
	seededThread,
	THREAD_ID,
	unreadCountOf,
} from "./test_support/board_seat_support.ts";

afterEach(closeAll);

const HOST_TIMEOUT = 30_000;

describe("a seat posts with no model call", () => {
	it("puts the posts of two seats in one thread", async () => {
		const { host, threadId } = await seededThread();
		const reply = await host.callBoard("beta", "pair-reply", { action: "reply", thread_id: threadId, text: BETA_TEXT });
		expect(reply.ok, "the seat reply must succeed").toBe(true);
		expect(threadId).toMatch(THREAD_ID);
		const rows = await host.boardPosts();
		expect(rows).toHaveLength(2);
		expect(rows.map((row) => row.threadId)).toEqual([threadId, threadId]);
		expect(rows.map((row) => row.text).sort()).toEqual([ALPHA_TEXT, BETA_TEXT].sort());
	}, HOST_TIMEOUT);

	it("shows the author of each post and ties it to the seat", async () => {
		const { host, threadId } = await seededThread();
		expect((await host.callBoard("beta", "author-reply", { action: "reply", thread_id: threadId, text: BETA_TEXT })).ok).toBe(true);
		const helpAlpha = await host.callBoard("alpha", "alpha-help", { action: "help" });
		expect(helpAlpha.ok).toBe(true);
		const helpBeta = await host.callBoard("beta", "beta-help", { action: "help" });
		expect(helpBeta.ok).toBe(true);
		// Board assigns each seat its own address at enrolment, and `help` names it.
		const alphaAddress = quotedField(helpAlpha, "agent_name");
		const betaAddress = quotedField(helpBeta, "agent_name");
		expect(alphaAddress).not.toBe(betaAddress);
		const rows = await host.boardPosts();
		expect(rows.find((row) => row.text === ALPHA_TEXT)?.author).toBe(alphaAddress);
		expect(rows.find((row) => row.text === BETA_TEXT)?.author).toBe(betaAddress);
	}, HOST_TIMEOUT);

	it("lets both seats read the thread", async () => {
		const { host, threadId } = await seededThread();
		expect((await host.callBoard("beta", "read-reply", { action: "reply", thread_id: threadId, text: BETA_TEXT })).ok).toBe(true);
		const alphaAddress = quotedField(await host.callBoard("alpha", "read-help", { action: "help" }), "agent_name");
		for (const [lead, dialogId] of [["alpha", "read-alpha"], ["beta", "read-beta"]] as const) {
			const read = await host.callBoard(lead, dialogId, { action: "read_thread", thread_id: threadId });
			expect(read.ok, `${lead} must read the thread`).toBe(true);
			const text = read.ok ? read.text : "";
			expect(text).toContain(ALPHA_TEXT);
			expect(text).toContain(BETA_TEXT);
			expect(text).toContain(alphaAddress);
		}
	}, HOST_TIMEOUT);

	it("lets the orchestrator read a seat's thread with callAsOrchestrator", async () => {
		const { host, threadId } = await seededThread();
		const address = quotedField(await host.callBoard("alpha", "orch-help", { action: "help" }), "agent_name");
		const read = await asOrchestrator(host, "orch-read", { action: "read_thread", thread_id: threadId });
		expect(read.ok, "the orchestrator read must succeed").toBe(true);
		const text = read.ok ? read.text : "";
		expect(text).toContain(ALPHA_TEXT);
		expect(text).toContain(address);
	}, HOST_TIMEOUT);

	it("saves the orchestrator's reply as /root, a third author", async () => {
		const { host, threadId } = await seededThread();
		expect((await host.callBoard("beta", "three-beta", { action: "reply", thread_id: threadId, text: BETA_TEXT })).ok).toBe(true);
		const reply = await asOrchestrator(host, "three-orch", { action: "reply", thread_id: threadId, text: "Seen by the orchestrator" });
		expect(reply.ok, "the orchestrator reply must succeed").toBe(true);
		const rows = await host.boardPosts();
		expect(rows).toHaveLength(3);
		expect(rows.find((row) => row.text === "Seen by the orchestrator")?.author).toBe("/root");
		expect(new Set(rows.map((row) => row.author)).size).toBe(3);
	}, HOST_TIMEOUT);

	it("counts the unread posts of a seat in its bridge result", async () => {
		const { host, threadId } = await seededThread();
		expect((await host.callBoard("beta", "unread-1", { action: "reply", thread_id: threadId, text: "second" })).ok).toBe(true);
		// This read sets the seat's last_read_message_id to the newest post of the thread.
		expect((await host.callBoard("alpha", "unread-read-1", { action: "read_thread", thread_id: threadId })).ok).toBe(true);
		expect((await host.callBoard("beta", "unread-2", { action: "reply", thread_id: threadId, text: "third" })).ok).toBe(true);
		const lastRead = await host.callBoard("alpha", "unread-read-2", { action: "read_thread", thread_id: threadId });
		expect(lastRead.ok).toBe(true);
		expect(unreadCountOf(lastRead)).toBe(1);
	}, HOST_TIMEOUT);
});