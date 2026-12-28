// The ways to a sub agent that are not an `Agent` call of the lead: none gives one without the board extension, and so without the loop limit.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agentCall, agentFile, LOOP, NESTED, openSubAgentScene, SUB, type SubAgentRegistry, type SubAgentScene } from "../../test_support/sub_agent_scene.ts";

let scene: SubAgentScene;
beforeEach(async () => {
	scene = await openSubAgentScene();
	scene.script(SUB, LOOP);
	scene.script(NESTED, LOOP);
});
afterEach(async () => {
	await scene.close();
	vi.unstubAllEnvs();
	expect(scene.errors).toEqual([]);
});

// A type whose file alone takes the extensions away serves a route that passes no option.
const ISOLATION = [
	{ what: "the option isolated: true", type: "general-purpose", options: { isolated: true }, prepare: async () => {} },
	{ what: "a type file with extensions: false", type: "bare", options: {}, prepare: () => scene.write("work/.pi/agents/bare.md", agentFile("extensions: false")) },
	{ what: "a type file with isolated: true", type: "hermetic", options: {}, prepare: () => scene.write("work/.pi/agents/hermetic.md", agentFile("isolated: true")) },
];

const task = { description: "read it", isBackground: true };
const settled = () => scene.next("subagents:completed", "subagents:failed");

/** Another extension asks over the event bus. Resolves when the sub agent has ended, or when none started. */
async function rpcSpawn(type: string, options: Record<string, unknown>): Promise<void> {
	const end = settled();
	const reply = scene.next("subagents:rpc:spawn:reply:r1");
	scene.eventBus.emit("subagents:rpc:spawn", { requestId: "r1", type, prompt: `${SUB} read it`, options: { ...task, ...options } });
	const { success } = (await reply) as { success: boolean };
	if (success) await end;
}

/** Another extension takes the manager of pi-subagents from the process. */
async function registrySpawn(type: string, options: Record<string, unknown>): Promise<void> {
	const registry = (globalThis as { [key: symbol]: unknown })[Symbol.for("pi-subagents:manager")] as SubAgentRegistry;
	const end = settled();
	try {
		registry.spawn(scene.other.pi, scene.other.ctx, type, `${SUB} read it`, { ...task, ...options });
	} catch {
		return; // A refused spawn starts nothing.
	}
	await end;
}

describe.each([
	{ route: "the subagents:rpc:spawn event", spawn: rpcSpawn },
	{ route: "the manager registry of pi-subagents", spawn: registrySpawn },
])("a spawn through $route", ({ spawn }) => {
	it.each(ISOLATION)("starts no sub agent without the loop limit, for $what", async ({ type, options, prepare }) => {
		await prepare();
		await spawn(type, options);
		expect(scene.requests(SUB), "requests of the sub agent").toBeLessThanOrEqual(5);
	});

	it("still starts a sub agent with the loop limit", async () => {
		await spawn("general-purpose", {});
		expect(scene.requests(SUB)).toBe(5);
	});
});

describe("a sub agent in print mode that starts its own sub agent", () => {
	/** The lead starts one sub agent, and that one makes this call. */
	async function nested(args: Record<string, unknown>): Promise<void> {
		scene.script(SUB, [agentCall(args, NESTED)]);
		await scene.lead([agentCall()]);
		expect(scene.requests(SUB), "requests of the sub agent").toBe(2);
	}

	it.each(ISOLATION)("gets none without the loop limit, for $what", async ({ type, options, prepare }) => {
		await prepare();
		await nested({ subagent_type: type, ...options });
		expect(scene.requests(NESTED), "requests of the sub agent of the sub agent").toBeLessThanOrEqual(5);
	});

	it.each([
		["no isolated", {}],
		["isolated: false", { isolated: false }],
	])("still gets one with the loop limit: %s", async (_what, args) => {
		await nested(args);
		expect(scene.requests(NESTED)).toBe(5);
	});
});

describe("a scheduled Agent call of the lead", () => {
	/** The lead schedules one job, due in a second. Gives the events of the scheduler. Resolves when the job has ended, if there is one. */
	async function schedule(args: Record<string, unknown>): Promise<unknown[]> {
		const events: unknown[] = [];
		const stop = scene.eventBus.on("subagents:scheduled", (event) => void events.push(event));
		const end = settled();
		await scene.lead([agentCall({ schedule: "+1s", run_in_background: true, ...args })]);
		if (!scene.results()[0]!.isError) await end;
		stop();
		return events;
	}

	it.each(ISOLATION)("schedules no job without the loop limit, for $what", async ({ type, options, prepare }) => {
		await prepare();
		const events = await schedule({ subagent_type: type, ...options });
		expect(scene.results()).toMatchObject([{ tool: "Agent", isError: true }]);
		expect(events).toEqual([]);
		expect(scene.requests(SUB), "requests of the sub agent").toBe(0);
	});

	it("still runs a scheduled sub agent with the loop limit", async () => {
		expect(await schedule({})).toContainEqual(expect.objectContaining({ type: "added" }));
		expect(scene.requests(SUB)).toBe(5);
	});
});

describe("a workflow of the lead", () => {
	/** The lead runs a workflow with one agent of `type`. Resolves when the workflow has ended, or when it did not start. */
	async function workflow(type: string): Promise<void> {
		const script = `export const meta = { name: "read", description: "read it" };\nreturn await agent("${SUB} read it", { agentType: "${type}" });`;
		const end = scene.next("subagents:workflow_settled");
		await scene.lead([{ name: "SubagentWorkflow", args: { script } }]);
		if (!scene.results()[0]!.isError) await end;
	}

	it.each(ISOLATION.filter(({ type }) => type !== "general-purpose"))("starts no sub agent without the loop limit, for $what", async ({ type, prepare }) => {
		await prepare();
		await workflow(type);
		expect(scene.requests(SUB), "requests of the sub agent").toBeLessThanOrEqual(5);
	});

	it("still starts a sub agent with the loop limit", async () => {
		await workflow("general-purpose");
		expect(scene.requests(SUB)).toBe(5);
	});
});
