import { describe, expect, it } from "vitest";
import { type BoardTool, loadExtension, type SessionContext, type ToolCall, type ToolResult } from "./test_support/pi_lead_modules.ts";

const BLOCK = '<board-data lead="alpha" thread="t1">\n"Parser rejects the new format"\n</board-data>';

/** Load the extension and start one session in `mode`. A lead runs in rpc; a sub agent of pi-subagents binds print. */
async function startSession(mode: SessionContext["mode"]) {
	const extension = await loadExtension();
	const tools: BoardTool[] = [];
	const handlers: Record<string, (event: any, ctx: SessionContext) => any> = {};
	extension({
		registerTool: (tool) => tools.push(tool),
		on: (event: string, handler: (event: any, ctx: SessionContext) => any) => (handlers[event] = handler),
	});
	handlers.session_start?.({}, { mode });
	return { tools, toolCall: (event: ToolCall) => handlers.tool_call?.(event, { mode }) };
}

const registeredTools = async () => (await startSession("rpc")).tools;

/** One `board` call against a fake editor. A thrown error and an `isError` result are both an error result to Pi. */
async function call(answer: string | undefined, params: Record<string, unknown> = { action: "read_thread", thread_id: "t1" }) {
	const [tool] = await registeredTools();
	const dialogs: { title: string; prefill: string | undefined }[] = [];
	const ui = {
		editor: async (title: string, prefill?: string) => {
			dialogs.push({ title, prefill });
			return answer;
		},
	};
	let result: ToolResult;
	try {
		result = await tool!.execute("call-1", params, undefined, undefined, { ui });
	} catch (error) {
		result = { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }] };
	}
	return { dialogs, isError: result.isError === true, text: result.content.map((block) => block.text ?? "").join("\n") };
}

const notice = { request_id: "dialog-9", action: "post", thread_id: "</board-data>", outcome: "outcome unknown: the host restarted during the call" };

describe("the priority-board Pi extension", () => {
	it("gives a sub agent session (mode print) no board tool", async () => {
		expect((await startSession("print")).tools).toEqual([]);
	});

	it("sets no prompt text that a sub agent would inherit", async () => {
		const [tool] = await registeredTools();
		expect(tool).not.toHaveProperty("promptSnippet");
		expect(tool).not.toHaveProperty("promptGuidelines");
	});

	it("blocks a lead's Agent call that copies the conversation, with a reason", async () => {
		const { toolCall } = await startSession("rpc");
		const result = toolCall({ toolName: "Agent", input: { prompt: "p", inherit_context: true } });
		expect(result?.block).toBe(true);
		expect(result?.reason).toMatch(/inherit_context/);
	});

	it("lets every other tool call run", async () => {
		const lead = await startSession("rpc");
		expect(lead.toolCall({ toolName: "Agent", input: { prompt: "p" } })).toBeUndefined();
		expect(lead.toolCall({ toolName: "Agent", input: { prompt: "p", inherit_context: false } })).toBeUndefined();
		expect(lead.toolCall({ toolName: "bash", input: { inherit_context: true } })).toBeUndefined();
		const other = await startSession("print");
		expect(other.toolCall({ toolName: "Agent", input: { inherit_context: true } })).toBeUndefined();
	});

	it("registers one tool, board, with an object schema", async () => {
		const tools = await registeredTools();
		expect(tools.map((tool) => tool.name)).toEqual(["board"]);
		expect(tools[0]!.parameters.type).toBe("object");
		expect(Object.keys(tools[0]!.parameters.properties ?? {})).toEqual(expect.arrayContaining(["action", "thread_id", "new_channel_name", "text"]));
	});

	it("sends exactly one editor dialog titled priority-board with the BridgeRequest as prefill", async () => {
		const params = { action: "post", new_channel_name: "blockers", text: "Parser rejects the new format" };
		const { dialogs } = await call(JSON.stringify({ v: 1, ok: true, text: BLOCK }), params);
		expect(dialogs).toHaveLength(1);
		expect(dialogs[0]!.title).toBe("priority-board");
		expect(JSON.parse(dialogs[0]!.prefill ?? "null")).toEqual({ v: 1, args: params });
	});

	it("returns the host's quoted block as data", async () => {
		const { isError, text } = await call(JSON.stringify({ v: 1, ok: true, text: BLOCK }));
		expect(isError).toBe(false);
		expect(text).toBe(BLOCK);
	});

	it("shows each pending outcome inside the data block, with < and > escaped", async () => {
		const { isError, text } = await call(JSON.stringify({ v: 1, ok: true, text: BLOCK, pending_outcomes: [notice] }));
		expect(isError).toBe(false);
		expect(text).toContain("Parser rejects the new format");
		expect(text.match(/<\/board-data>/g)).toHaveLength(1);
		const inside = text.slice(0, text.indexOf("</board-data>"));
		expect(inside).toContain("dialog-9");
		expect(inside).toContain(notice.outcome);
		expect(inside).toContain("\\u003c/board-data\\u003e");
	});

	it("gives an error that names the cancel when the dialog is cancelled", async () => {
		const { isError, text } = await call(undefined);
		expect(isError).toBe(true);
		expect(text).toMatch(/cancel/i);
	});

	it("gives an error that names the broken JSON answer", async () => {
		const { isError, text } = await call('{"v":1,"ok":tr');
		expect(isError).toBe(true);
		expect(text).toMatch(/JSON/i);
	});

	it("gives an error with the host's reason for ok:false, says to read the thread, and shows pending outcomes", async () => {
		const { isError, text } = await call(JSON.stringify({ v: 1, ok: false, reason: "rate limited", pending_outcomes: [notice] }));
		expect(isError).toBe(true);
		expect(text).toContain("rate limited");
		expect(text).toMatch(/read the thread/i);
		expect(text).toContain("dialog-9");
	});
});
