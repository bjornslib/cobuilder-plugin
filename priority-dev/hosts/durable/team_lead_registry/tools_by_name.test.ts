import { describe, expect, it } from "vitest";
import { openWaiting } from "../board_wake/held_item_scene.ts";
import { LEADS } from "../board_wake/steer_scene.ts";
import { NOT_WAITING } from "../board_wake/waiting_scene.ts";
import { callTools } from "../test_support/call_tools.ts";
import { type ToolCall, toolCallModels } from "../test_support/tool_call_model.ts";

// openrig-borrowings slice 13: inspect_workspace, session_transcript, and restart_team_lead take the name of a team lead or its id.

const TIMEOUT = 90_000;
const [, B] = LEADS;

async function open() {
	const h = await openWaiting({ models: toolCallModels() });
	await h.stop(B, NOT_WAITING);
	const call = async (name: ToolCall["name"], args: Record<string, unknown>) => (await callTools(h, [{ name, args }])).get(name)!;
	return { ...h, call, name: h.oversight.leadName(B)! };
}

describe.each([
	["name", (h: { name: string }) => h.name],
	["id", () => B],
])("a tool that gets the %s of a lead", (_kind, named) => {
	it("session_transcript reads the session file of that lead", { timeout: TIMEOUT }, async () => {
		const h = await open();
		const result = await h.call("session_transcript", { childId: named(h) });
		expect(result).toContain("I stopped.");
	});

	it("inspect_workspace looks for the folder of that lead", { timeout: TIMEOUT }, async () => {
		const h = await open();
		const result = await h.call("inspect_workspace", { childId: named(h), question: "What changed?" });
		// The fake session file names no folder, so this answer proves that the lead was found.
		expect(result).toContain("the session file names no folder");
	});

	it("restart_team_lead starts that lead by its id, and leaves it when it runs", { timeout: TIMEOUT }, async () => {
		const h = await open();
		h.route.stopped.add(B);
		expect(await h.call("restart_team_lead", { childId: named(h) })).toContain("started again");
		expect(h.route.restarts).toEqual([B]);
		expect(await h.call("restart_team_lead", { childId: named(h) })).toContain("already runs");
		expect(h.route.restarts).toEqual([B]);
	});
});

describe("a tool that gets a name that no lead has", () => {
	it.each<[ToolCall["name"], Record<string, unknown>]>([
		["session_transcript", {}],
		["inspect_workspace", { question: "What changed?" }],
		["restart_team_lead", {}],
	])("%s says that the lead is unknown, and starts nothing", { timeout: TIMEOUT }, async (tool, args) => {
		const h = await open();
		h.route.stopped.add(B);
		expect(await h.call(tool, { childId: "reader-fixer", ...args })).toMatch(/unknown team lead reader-fixer/i);
		expect(h.route.restarts).toEqual([]);
	});
});
