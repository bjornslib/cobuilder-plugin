// A team lead cannot start a sub agent that runs without the board extension: that sub agent has no loop limit. These are the `Agent` calls.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentCall, agentFile, LOOP, openSubAgentScene, SUB, type SubAgentScene } from "../../test_support/sub_agent_scene.ts";

let scene: SubAgentScene;
beforeEach(async () => {
	scene = await openSubAgentScene();
	scene.script(SUB, LOOP);
});
afterEach(async () => {
	await scene.close();
	vi.unstubAllEnvs();
	expect(scene.errors).toEqual([]);
});

/** The call of the lead starts no sub agent, and gets the reason as an error. */
async function refusalOf(args: Record<string, unknown>): Promise<string> {
	await scene.lead([agentCall(args)]);
	expect(scene.requests(SUB), "requests of the sub agent").toBe(0);
	expect(scene.results()).toMatchObject([{ tool: "Agent", isError: true }]);
	return scene.results()[0]!.text;
}

/** The sub agent starts, and its turn ends at the loop limit. */
async function limitedSubAgent(args: Record<string, unknown>): Promise<void> {
	await scene.lead([agentCall(args)]);
	expect(scene.requests(SUB), "requests of the sub agent").toBe(5);
	expect(scene.results()).toMatchObject([{ tool: "Agent", isError: false }]);
}

describe("an Agent call of the lead that takes the extensions from the sub agent", () => {
	it("is refused for isolated: true, with a reason that says to call without it", async () => {
		expect(await refusalOf({ isolated: true })).toMatch(/isolated.*without/is);
	});

	it.each([
		["isolated: true", "agent/agents", "isolated: true"],
		["extensions: false", "work/.pi/agents", "extensions: false"],
		["extensions: none", "work/.agents/agents", "extensions: none"],
		["inherit_extensions: false", "work/.pi/agents", "inherit_extensions: false"],
		["a list without the board extension", "agent/agents", "extensions: mcp, web-tools"],
		["a list in YAML form without it", "work/.pi/agents", "extensions: [mcp]"],
		["exclude_extensions of the board extension", "work/.pi/agents", "exclude_extensions: Priority-Board"],
	])("is refused for a type file with %s", async (_what, dir, field) => {
		const path = await scene.write(`${dir}/bare.md`, agentFile(field));
		const reason = await refusalOf({ subagent_type: "bare" });
		expect(reason).toContain(path);
		expect(reason).toMatch(/another agent type|without/i);
	});

	it("is refused when the frontmatter names the type, in another case and with outer spaces", async () => {
		await scene.write("work/.pi/agents/some-file.md", agentFile('name: "Code Reviewer"\nextensions: false'));
		await refusalOf({ subagent_type: " code reviewer " });
	});

	it("is refused when the unknown type runs a general-purpose file that takes them away", async () => {
		await scene.write("agent/agents/general-purpose.md", agentFile("isolated: true"));
		await refusalOf({ subagent_type: "no-such-type" });
	});

	it("is refused when the disabled type runs a fallback type that takes them away", async () => {
		await scene.write("work/.pi/agents/reviewer.md", agentFile("enabled: false"));
		await scene.write("work/.pi/agents/helper.md", agentFile("extensions: false"));
		await scene.write("work/.pi/subagents.json", JSON.stringify({ fallbackSubagent: "helper" }));
		// pi-subagents reads its settings when it loads.
		await scene.reload();
		await refusalOf({ subagent_type: "reviewer" });
	});
});

describe("an Agent call of the lead that keeps the extensions", () => {
	it.each([
		["no isolated", {}],
		["isolated: false", { isolated: false }],
	])("starts a sub agent with the loop limit: %s", async (_what, args) => {
		await limitedSubAgent(args);
	});

	it.each([
		["isolated: false", "isolated: false"],
		['isolated: "true", which is no boolean', 'isolated: "true"'],
		["extensions: true", "extensions: true"],
		["a list with the board extension", "extensions: mcp, Priority-Board"],
		["every extension", 'extensions: "*"'],
		["the exclusion of another extension", "exclude_extensions: mcp"],
	])("starts a type whose file has %s", async (_what, field) => {
		await scene.write("work/.pi/agents/full.md", agentFile(field));
		await limitedSubAgent({ subagent_type: "full" });
	});

	it("starts a type while the file of another type takes the extensions away", async () => {
		await scene.write("work/.pi/agents/bare.md", agentFile("extensions: false"));
		await scene.write("work/.pi/agents/full.md", agentFile("extensions: true"));
		await limitedSubAgent({ subagent_type: "full" });
	});

	it("starts the project type that keeps them, over a global file of the same name that takes them away", async () => {
		await scene.write("agent/agents/full.md", agentFile("extensions: false"));
		await scene.write("work/.pi/agents/full.md", agentFile("extensions: true"));
		await limitedSubAgent({ subagent_type: "full" });
	});

	it("starts a general-purpose sub agent while only the fallback type takes them away", async () => {
		await scene.write("work/.pi/agents/helper.md", agentFile("extensions: false"));
		await scene.write("work/.pi/subagents.json", JSON.stringify({ fallbackSubagent: "helper" }));
		await scene.reload();
		await limitedSubAgent({});
	});

	it("starts the built-in Explore while a general-purpose file takes them away", async () => {
		await scene.write("agent/agents/general-purpose.md", agentFile("isolated: true"));
		await limitedSubAgent({ subagent_type: "Explore" });
	});

	/** The lead starts one sub agent, which answers at once. Gives its id. */
	async function startedSubAgent(args: Record<string, unknown> = {}): Promise<string> {
		scene.script(SUB, []);
		const started = scene.next("subagents:started");
		await scene.lead([agentCall(args)]);
		expect(scene.requests(SUB)).toBe(1);
		scene.script(SUB, LOOP);
		const { id } = (await started) as { id: string };
		return id;
	}

	it.each([
		["that still runs in memory", async () => {}],
		["that a reload put away", () => scene.reload()],
	])("resumes a sub agent %s, with the loop limit", async (_what, before) => {
		const id = await startedSubAgent();
		await before();
		await scene.lead([agentCall({ resume: id })]);
		expect(scene.requests(SUB)).toBe(1 + 5);
	});

	// A resume of a saved sub agent reads the type file again, and pi-subagents drops the other arguments of the call.
	it("resumes no saved sub agent without extensions when its type file now turns them off", async () => {
		await scene.write("work/.pi/agents/helper.md", agentFile("extensions: true"));
		const id = await startedSubAgent({ subagent_type: "helper" });
		await scene.write("work/.pi/agents/helper.md", agentFile("extensions: false"));
		await scene.reload();
		await scene.lead([agentCall({ resume: id, subagent_type: "helper" })]);
		expect(scene.requests(SUB) - 1, "requests of the resumed sub agent").toBeLessThanOrEqual(5);
	});

	// A resume ignores the type of the call, so another type is no way on.
	it("says to start a new sub agent without resume, when it refuses a resume", async () => {
		await scene.write("work/.pi/agents/helper.md", agentFile("extensions: true"));
		const id = await startedSubAgent({ subagent_type: "helper" });
		await scene.write("work/.pi/agents/helper.md", agentFile("extensions: false"));
		await scene.reload();
		await scene.lead([agentCall({ resume: id, subagent_type: "helper" })]);
		const refused = scene.results().at(-1)!;
		expect(refused.isError).toBe(true);
		expect(refused.text).not.toMatch(/another agent type/i);
		expect(refused.text).toMatch(/new sub[ -]?agent/i);
		expect(refused.text).toMatch(/without\W+resume/i);
	});
});
