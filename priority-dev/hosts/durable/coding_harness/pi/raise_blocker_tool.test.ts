import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type LeadFolder, type LeadSession, openLeadExtension, writtenLeadFolder } from "../../test_support/team_lead_extension_scene.ts";

// Slice 28 of priority-dev-board: the tool `raise_blocker` of the team lead extension. It asks the host with the same dialog as `board`.

type Schema = { properties?: Record<string, { type?: string }>; required?: string[] };
type Execute = (id: string, params: object, signal: undefined, update: undefined, ctx: object) => Promise<{ content: { text: string }[] }>;

let folder: LeadFolder;
const sessions: LeadSession[] = [];
beforeAll(async () => void (folder = await writtenLeadFolder("role")));
afterAll(async () => {
	vi.unstubAllEnvs();
	await Promise.all(sessions.map((session) => session.close()));
	await folder.remove();
});

async function toolIn(mode: "rpc" | "print") {
	const session = await openLeadExtension(folder.agentDir, mode);
	sessions.push(session);
	expect(session.errors).toEqual([]);
	return session.tools().find((tool) => tool.name === "raise_blocker");
}

/** The tool of an RPC lead, run with a host that answers `answer`. `dialogs` holds what the lead wrote. */
async function run(params: object, answer: object | undefined) {
	const tool = await toolIn("rpc");
	expect(tool, "an RPC lead has raise_blocker").toBeDefined();
	const dialogs: { title: string; request: unknown }[] = [];
	const editor = async (title: string, prefill: string) => {
		dialogs.push({ title, request: JSON.parse(prefill) });
		return answer === undefined ? undefined : JSON.stringify(answer);
	};
	const result = (tool!.execute as unknown as Execute)("call-1", params, undefined, undefined, { ui: { editor } });
	return { dialogs, result };
}

const PARAMS = { to: "lead-8", problem: "the queue drops an item", tried: "a lock", need: "the retry rule" };

describe("raise_blocker", () => {
	it("is a tool of an RPC lead and of no sub agent, and sets no prompt text of its own", async () => {
		const tool = await toolIn("rpc");
		expect(tool, "an RPC lead has raise_blocker").toBeDefined();
		expect(await toolIn("print"), "a sub agent runs in print mode").toBeUndefined();
		expect(tool).not.toHaveProperty("promptSnippet");
		expect(tool).not.toHaveProperty("promptGuidelines");
	});

	it("takes problem, tried, and need, and `to` only when the lead names a member", async () => {
		const schema = (await toolIn("rpc"))?.parameters as Schema | undefined;
		expect(Object.keys(schema?.properties ?? {}).sort()).toEqual(["need", "problem", "to", "tried"]);
		expect([...(schema?.required ?? [])].sort()).toEqual(["need", "problem", "tried"]);
	});

	it("asks the host once with the board call raise_blocker, and gives the lead its answer", async () => {
		const text = '<board-data>\n"raised"\n</board-data>';
		const { dialogs, result } = await run(PARAMS, { v: 1, ok: true, text });
		expect((await result).content.map((block) => block.text)).toEqual([text]);
		expect(dialogs).toEqual([{ title: "priority-board", request: { v: 1, args: { action: "raise_blocker", ...PARAMS } } }]);
	});

	it.each([
		["a refusal of the host", { v: 1, ok: false, reason: "no member nobody; members: lead-8" }, "members: lead-8"],
		["a cancelled dialog", undefined, "cancelled"],
	])("fails on %s", async (_case, answer, message) => {
		const { result } = await run(PARAMS, answer);
		await expect(result).rejects.toThrow(message);
	});
});
