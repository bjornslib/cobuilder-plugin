import { afterEach, describe, expect, it } from "vitest";
import type { BoardFamilyHost, BridgeResult } from "./board_family_contract.ts";
import { ALPHA_TEXT, closeAll, openTestHost } from "./test_support/board_seat_support.ts";
import { loadAnswerBoardDialog } from "./test_support/pi_lead_modules.ts";

afterEach(closeAll);

const HOST_TIMEOUT = 30_000;

const request = (id: string, prefill: string, over: Record<string, unknown> = {}) => ({
	type: "extension_ui_request",
	id,
	method: "editor",
	title: "priority-board",
	prefill,
	...over,
});
const boardRequest = (id: string, args: Record<string, unknown>) => request(id, JSON.stringify({ v: 1, args }));

/** Answer one event and give back what was written and what was returned. */
async function answer(host: BoardFamilyHost, event: unknown) {
	const answerBoardDialog = await loadAnswerBoardDialog();
	const written: string[] = [];
	const line = await answerBoardDialog(event, host, "alpha", (out) => void written.push(out));
	return { line, written };
}

function responseOf(line: string | undefined, id: string): BridgeResult {
	expect(line, "a response line").toBeTypeOf("string");
	expect(line!.trim()).not.toContain("\n");
	const response = JSON.parse(line!) as { type: string; id: string; value: string };
	expect(response).toMatchObject({ type: "extension_ui_response", id });
	return JSON.parse(response.value) as BridgeResult;
}

describe("the host answers the board dialog of a Pi lead", () => {
	it("posts, then reads the post back, through the real host", async () => {
		const host = await openTestHost();
		const post = await answer(host, boardRequest("dialog-1", { action: "post", new_channel_name: "blockers", text: ALPHA_TEXT }));
		expect(responseOf(post.line, "dialog-1").ok).toBe(true);
		expect(post.written).toEqual([post.line]);
		const rows = await host.boardPosts();
		expect(rows.map((row) => row.text)).toEqual([ALPHA_TEXT]);
		const read = await answer(host, boardRequest("dialog-2", { action: "read_thread", thread_id: rows[0]!.threadId }));
		const result = responseOf(read.line, "dialog-2");
		expect(result.ok ? result.text : result.reason).toContain(ALPHA_TEXT);
		expect(result.ok).toBe(true);
	}, HOST_TIMEOUT);

	it.each([
		["not JSON", "post it"],
		["no args", JSON.stringify({ v: 1 })],
		["another version", JSON.stringify({ v: 2, args: { action: "help" } })],
	])("answers ok:false and reaches no seat for a prefill with %s", async (_name, prefill) => {
		const host = await openTestHost();
		const calls: string[] = [];
		const spied: BoardFamilyHost = { ...host, callBoard: (lead, id, args) => (calls.push(id), host.callBoard(lead, id, args)) };
		const { line } = await answer(spied, request("dialog-bad", prefill));
		const result = responseOf(line, "dialog-bad");
		expect(result.ok).toBe(false);
		expect(result.ok ? "" : result.reason).not.toBe("");
		expect(calls).toEqual([]);
	}, HOST_TIMEOUT);

	it("answers ok:false to an editor request with another title and reaches no seat", async () => {
		const host = await openTestHost();
		const calls: string[] = [];
		const spied: BoardFamilyHost = { ...host, callBoard: (lead, id, args) => (calls.push(id), host.callBoard(lead, id, args)) };
		const prefill = JSON.stringify({ v: 1, args: { action: "help" } });
		const { line, written } = await answer(spied, request("dialog-title", prefill, { title: "Edit the commit message" }));
		const result = responseOf(line, "dialog-title");
		expect(result.ok).toBe(false);
		expect(result.ok ? "" : result.reason).not.toBe("");
		expect(written).toEqual([line]);
		expect(calls).toEqual([]);
	}, HOST_TIMEOUT);

	it("ignores every other event: it writes nothing and calls no seat", async () => {
		const host = await openTestHost();
		const calls: string[] = [];
		const spied: BoardFamilyHost = { ...host, callBoard: (lead, id, args) => (calls.push(id), host.callBoard(lead, id, args)) };
		const prefill = JSON.stringify({ v: 1, args: { action: "help" } });
		const others = [
			{ type: "agent_start" },
			request("d-2", prefill, { method: "input" }),
			request("d-3", prefill, { type: "message_update" }),
			null,
		];
		for (const event of others) expect(await answer(spied, event)).toEqual({ line: undefined, written: [] });
		expect(calls).toEqual([]);
	}, HOST_TIMEOUT);

	it("marks the pending outcomes of the result as reported only after the write", async () => {
		const host = await openTestHost();
		const answerBoardDialog = await loadAnswerBoardDialog();
		const order: unknown[] = [];
		const pending = ["old-1", "old-2"].map((request_id) => ({ request_id, action: "post", outcome: "not run: the host restarted" }));
		const restarted: BoardFamilyHost = {
			...host,
			callBoard: async (lead, id, args) => ({ ...(await host.callBoard(lead, id, args)), pending_outcomes: pending }),
			markLeadReported: async (lead, ids) => void order.push(["mark", lead, ids]),
		};
		await answerBoardDialog(boardRequest("dialog-3", { action: "help" }), restarted, "alpha", async () => {
			await new Promise((resolve) => setTimeout(resolve, 20));
			order.push("written");
		});
		expect(order).toEqual(["written", ["mark", "alpha", ["old-1", "old-2"]]]);
	}, HOST_TIMEOUT);

	it("leaves the outcomes pending when the write fails", async () => {
		const host = await openTestHost();
		const answerBoardDialog = await loadAnswerBoardDialog();
		const marked: string[][] = [];
		const restarted: BoardFamilyHost = {
			...host,
			callBoard: async () => ({ v: 1, ok: false, reason: "outcome unknown", pending_outcomes: [{ request_id: "old-1", action: "post", outcome: "not run: the host restarted" }] }),
			markLeadReported: async (_lead, ids) => void marked.push(ids),
		};
		const write = () => Promise.reject(new Error("the pipe is closed"));
		await expect(answerBoardDialog(boardRequest("dialog-4", { action: "help" }), restarted, "alpha", write)).rejects.toThrow("the pipe is closed");
		expect(marked).toEqual([]);
	}, HOST_TIMEOUT);
});
