import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeEnv, opened, resetOpened, type FakeRpcProcess } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { loadCreateRpcTeamLeadRoute } from "../test_support/stop_delivery_modules.ts";
import type { BridgeResult, TeamLeadBoard } from "../team_lead_board/team_lead_board_contract.ts";
import type { TeamLeadRoute } from "./team_lead_route.ts";

// Slice 10: a team lead process is answered over its pipe. pi-env `openProcess` is a fake: no program starts.
vi.mock("@earendil-works/pi-env", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@earendil-works/pi-env")>();
	const { fakeOpenProcess } = await import("../../../probes/remote_coding/test_support/fake_open_process.ts");
	return { ...actual, openProcess: fakeOpenProcess };
});

beforeEach(() => {
	resetOpened();
});

const settle = (ms = 100) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const processOf = (index: number) => opened.calls[index]!.process;
const written = (process: FakeRpcProcess) => process.written.join("").split("\n").filter(Boolean).map((line) => JSON.parse(line) as Record<string, unknown>);
const responses = (process: FakeRpcProcess) => written(process).filter((line) => line.type === "extension_ui_response");
const resultOf = (line: Record<string, unknown> | undefined) => JSON.parse(line?.value as string) as BridgeResult;

const request = (id: string, fields: Record<string, unknown> = {}) =>
	`${JSON.stringify({ type: "extension_ui_request", id, method: "editor", title: "priority-board", prefill: JSON.stringify({ v: 1, args: { action: "read_thread", thread_id: "t1" } }), ...fields })}\n`;

const OK: BridgeResult = { v: 1, ok: true, text: '<board-data>\n"hello\\n"\n</board-data>' };
const notice = (request_id: string) => ({ request_id, action: "post", outcome: "not run: the host restarted" });

/** A board that records its calls. `answer` gives the result of each call. `marks` also holds the responses that stdin had at the mark. */
function fakeBoard(answer: (dialogId: string) => BridgeResult | Promise<BridgeResult> = () => OK) {
	const calls: unknown[][] = [];
	const marks: { childId: string; ids: string[]; writtenBefore: unknown[] }[] = [];
	const board: TeamLeadBoard = {
		async callBoard(childId, dialogId, args) {
			calls.push([childId, dialogId, args]);
			return answer(dialogId);
		},
		async markLeadReported(childId, ids) {
			marks.push({ childId, ids, writtenBefore: opened.calls.flatMap((call) => responses(call.process).map((line) => line.id)) });
		},
	};
	return { board, calls, marks };
}

async function makeRoute(board?: TeamLeadBoard) {
	const createRpcTeamLeadRoute = await loadCreateRpcTeamLeadRoute();
	const { env } = fakeEnv("/work/box");
	const route = createRpcTeamLeadRoute({ env, sessionDir: "/tmp/priority-dev/sessions", leafId: async () => "leaf-1" }) as TeamLeadRoute;
	if (board !== undefined) {
		expect(typeof route.onBoard, "the route takes the board").toBe("function");
		route.onBoard?.(board);
	}
	const stops: string[] = [];
	route.onStop(async (stop) => void stops.push(stop.childId));
	const { childId } = await route.start("Fix the reader");
	return { route, childId, stops, pi: processOf(0) };
}

describe("a board dialog of a team lead", () => {
	it("calls the board with the team lead, the dialog id, and the args, and writes its result as the dialog response", async () => {
		const { board, calls } = fakeBoard();
		const { childId, pi } = await makeRoute(board);
		pi.emitStdout(request("d1"));
		await settle();
		expect(calls).toEqual([[childId, "d1", { action: "read_thread", thread_id: "t1" }]]);
		expect(responses(pi)).toEqual([{ type: "extension_ui_response", id: "d1", value: JSON.stringify(OK) }]);
		expect(pi.written.at(-1)?.endsWith("\n")).toBe(true);
	});

	it("takes the team lead from the pipe", async () => {
		const { board, calls } = fakeBoard();
		const { route, pi } = await makeRoute(board);
		const second = await route.start("Task two");
		processOf(1).emitStdout(request("d2"));
		await settle();
		expect(calls.map((call) => call[0])).toEqual([second.childId]);
		expect(responses(processOf(1)).map((line) => line.id)).toEqual(["d2"]);
		expect(responses(pi)).toEqual([]);
	});

	it("answers two open dialogs, each with its own result, in the order that the board ends them", async () => {
		const waiting = new Map<string, (result: BridgeResult) => void>();
		const { board } = fakeBoard((id) => new Promise((resolve) => void waiting.set(id, resolve)));
		const { pi } = await makeRoute(board);
		pi.emitStdout(request("d1") + request("d2"));
		await settle();
		waiting.get("d2")?.({ v: 1, ok: false, reason: "second" });
		await settle();
		waiting.get("d1")?.({ v: 1, ok: false, reason: "first" });
		await settle();
		expect(responses(pi).map((line) => [line.id, resultOf(line)])).toEqual([
			["d2", { v: 1, ok: false, reason: "second" }],
			["d1", { v: 1, ok: false, reason: "first" }],
		]);
	});
});

describe("the lead-reported mark", () => {
	const withNotices: BridgeResult = { ...OK, pending_outcomes: [notice("old-1"), notice("old-2")] };

	it("marks the request ids of the pending outcomes after the response is written", async () => {
		const { board, marks } = fakeBoard(() => withNotices);
		const { childId, pi } = await makeRoute(board);
		pi.emitStdout(request("d1"));
		await settle();
		expect(marks).toEqual([{ childId, ids: ["old-1", "old-2"], writtenBefore: ["d1"] }]);
	});

	it("marks them for a refused result too", async () => {
		const { board, marks } = fakeBoard(() => ({ v: 1, ok: false, reason: "rate limited", pending_outcomes: [notice("old-1")] }));
		const { pi } = await makeRoute(board);
		pi.emitStdout(request("d1"));
		await settle();
		expect(marks.map((mark) => mark.ids)).toEqual([["old-1"]]);
	});

	it("marks nothing for a result with no pending outcome", async () => {
		const { board, marks } = fakeBoard();
		const { pi } = await makeRoute(board);
		pi.emitStdout(request("d1"));
		await settle();
		expect(responses(pi)).toHaveLength(1);
		expect(marks.flatMap((mark) => mark.ids)).toEqual([]);
	});

	it("marks nothing when the write of the response fails", async () => {
		const { board, calls, marks } = fakeBoard(() => withNotices);
		const { pi } = await makeRoute(board);
		pi.write = () => {
			throw new Error("stdin is closed");
		};
		pi.emitStdout(request("d1"));
		await settle();
		expect(calls).toHaveLength(1);
		expect(marks).toEqual([]);
	});

	for (const [end, endProcess] of [
		["restarts", (route: TeamLeadRoute, childId: string) => route.restart(childId)],
		["ends", async () => processOf(0).exit(0)],
	] as const) {
		it(`writes no response and marks nothing when the lead process ${end} before the board answers`, async () => {
			const { promise, resolve } = Promise.withResolvers<BridgeResult>();
			const { board, calls, marks } = fakeBoard(() => promise);
			const { route, childId, pi } = await makeRoute(board);
			pi.emitStdout(request("d1"));
			await settle();
			expect(calls).toHaveLength(1);
			await endProcess(route, childId);
			await settle();
			resolve(withNotices);
			await settle();
			expect(opened.calls.flatMap((call) => responses(call.process))).toEqual([]);
			expect(marks).toEqual([]);
		});
	}

	it("answers a dialog of the new process after a restart", async () => {
		const { board } = fakeBoard();
		const { route, childId } = await makeRoute(board);
		await route.restart(childId);
		processOf(1).emitStdout(request("d9"));
		await settle();
		expect(responses(processOf(1)).map((line) => line.id)).toEqual(["d9"]);
	});
});

describe("a dialog that is not a board call", () => {
	for (const [name, fields] of [
		["another title", { title: "Edit the plan" }],
		["a prefill that is not JSON", { prefill: "read the thread" }],
		["no prefill", { prefill: undefined }],
		["a prefill that is null", { prefill: "null" }],
		["another version", { prefill: JSON.stringify({ v: 2, args: {} }) }],
		["no args", { prefill: JSON.stringify({ v: 1 }) }],
		["args that are a list", { prefill: JSON.stringify({ v: 1, args: ["post"] }) }],
	] as const) {
		it(`answers ok false for ${name}, and calls no board`, async () => {
			const { board, calls } = fakeBoard();
			const { pi } = await makeRoute(board);
			pi.emitStdout(request("d1", fields));
			await settle();
			expect(responses(pi).map((line) => line.id)).toEqual(["d1"]);
			expect(resultOf(responses(pi)[0])).toEqual({ v: 1, ok: false, reason: expect.stringMatching(/\S/) });
			expect(calls).toEqual([]);
		});
	}

	it("answers ok false when the route has no board", async () => {
		const { pi } = await makeRoute();
		pi.emitStdout(request("d1"));
		await settle();
		expect(responses(pi).map((line) => line.id)).toEqual(["d1"]);
		expect(resultOf(responses(pi)[0])).toEqual({ v: 1, ok: false, reason: expect.stringMatching(/\S/) });
	});

	it("ignores the other events of Pi", async () => {
		const { board, calls } = fakeBoard();
		const { pi } = await makeRoute(board);
		pi.emitStdout('{"type":"extension_ui_request","id":"n1","method":"notify","message":"priority-board"}\n');
		pi.emitStdout('{"type":"extension_ui_request","id":"s1","method":"setStatus","statusKey":"priority-board"}\n');
		pi.emitStdout('{"type":"message_update","id":"m1","title":"priority-board"}\nnot json\n');
		await settle();
		expect(responses(pi)).toEqual([]);
		pi.emitStdout(request("d1"));
		await settle();
		expect(calls.map((call) => call[1])).toEqual(["d1"]);
		expect(responses(pi).map((line) => line.id)).toEqual(["d1"]);
	});
});

describe("an open dialog", () => {
	it("holds back no stop and no steer of the team lead", async () => {
		const { promise, resolve } = Promise.withResolvers<BridgeResult>();
		const { board } = fakeBoard(() => promise);
		const { route, childId, stops, pi } = await makeRoute(board);
		pi.emitStdout(request("d1"));
		const sent = route.steer(childId, "Run the tests again.");
		await settle();
		pi.emitStdout('{"type":"response","command":"prompt","success":true,"data":{"disposition":"queued"}}\n{"type":"agent_settled"}\n');
		expect(await sent).toBe("queued");
		await settle();
		expect(stops).toEqual([childId]);
		expect(responses(pi)).toEqual([]);
		resolve(OK);
		await settle();
		expect(responses(pi).map((line) => line.id)).toEqual(["d1"]);
	});
});
