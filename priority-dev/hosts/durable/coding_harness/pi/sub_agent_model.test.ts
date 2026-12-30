// Slice 19, New team leads start their sub agents on your default model: a real Pi session of the lead with the real pi-subagents package, in the
// agent folder that the real launch script wrote. The models are faux, and each request shows its model, its system prompt, and its tools.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openSandboxFixture, type SandboxFixture } from "../../test_support/sandbox_launch_fixture.ts";
import { BUILT_IN, launchLead } from "../../test_support/sub_agent_launch.ts";
import { agentCall, LEAD, openSubAgentScene, type SeenRequest, SUB, type SubAgentScene } from "../../test_support/sub_agent_scene.ts";

/** The longest line of the role prompt of a team lead: a session whose prompt holds it got the role. */
const ROLE_LINE = readFileSync(new URL("../../../../agents/team_lead.md", import.meta.url), "utf8")
	.split("\n")
	.reduce((longest, line) => (line.trim().length > longest.length ? line.trim() : longest), "");

const open: { fixture: SandboxFixture; scene: SubAgentScene }[] = [];

afterEach(async () => {
	for (const { fixture, scene } of open.splice(0)) {
		await scene.close();
		await fixture.close();
	}
	vi.unstubAllEnvs();
});

/** A started team lead whose host names `subAgentModel`. */
async function startedLead(subAgentModel: string | undefined): Promise<SubAgentScene> {
	const fixture = await openSandboxFixture();
	const scene = await openSubAgentScene({ agentDir: await launchLead(fixture, subAgentModel) });
	open.push({ fixture, scene });
	return scene;
}

/** The first request of one sub agent of this type, which the lead starts. */
async function subAgentOf(scene: SubAgentScene, type: string): Promise<SeenRequest> {
	const before = scene.seen(SUB).length;
	await scene.lead([agentCall({ subagent_type: type })]);
	expect(scene.errors).toEqual([]);
	const request = scene.seen(SUB)[before];
	expect(request, `the ${type} sub agent made a request`).toBeDefined();
	return request as SeenRequest;
}

/**
 * pi-subagents adds this line to its own general-purpose type only, never to a type that a file gives. A file can carry it in its body,
 * which pi-subagents wraps in `agent_instructions`, or leave it out.
 */
const DELEGATION = /(\n\n<agent_instructions>\n)?(\n\n)?You are already the dedicated agent for this task\.[^\n]*(\n<\/agent_instructions>)?/;

/** The prompt and the tools with the temp folders of this run and the line of `DELEGATION` taken out, so two runs compare. */
function shapeOf(scene: SubAgentScene, { system, tools }: SeenRequest) {
	const { agentDir, cwd } = scene.folders;
	return { system: system.replaceAll(cwd, "<work>").replaceAll(agentDir, "<agent>").replace(DELEGATION, ""), tools };
}

describe("a built-in sub agent of a new team lead", { timeout: 120_000 }, () => {
	it.each(BUILT_IN)("of type %s runs on the sub agent model, and the lead keeps its own", async (type) => {
		const scene = await startedLead("faux/sub");
		expect((await subAgentOf(scene, type)).model).toBe("sub");
		expect(scene.seen(LEAD).map((request) => request.model)).toEqual(expect.arrayContaining(["scripted"]));
		expect(scene.seen(LEAD).every((request) => request.model === "scripted")).toBe(true);
	});

	it.each(BUILT_IN)("of type %s gets no role prompt of the team lead", async (type) => {
		const scene = await startedLead("faux/sub");
		const sub = await subAgentOf(scene, type);
		expect(sub.model, "the sub agent is the one of the host").toBe("sub");
		expect(ROLE_LINE.length).toBeGreaterThan(20);
		expect(scene.seen(LEAD)[0]?.system, "the lead has its role").toContain(ROLE_LINE);
		expect(sub.system).not.toContain(ROLE_LINE);
	});

	it.each(BUILT_IN)("of type %s keeps the prompt and the tools that it has with no sub agent model", async (type) => {
		const plain = await startedLead(undefined);
		const before = await subAgentOf(plain, type);
		expect(before.model, "with no sub agent model it runs on the model of the lead").toBe("scripted");
		const expected = shapeOf(plain, before);
		const scene = await startedLead("faux/sub");
		const after = await subAgentOf(scene, type);
		expect(after.model).toBe("sub");
		expect(expected.tools.length, "the run shows its tools").toBeGreaterThan(0);
		expect(shapeOf(scene, after)).toEqual(expected);
	});
});

describe("an agent type file of the work folder", { timeout: 120_000 }, () => {
	const file = (name: string) => `---\nname: ${name}\ndescription: d\nmodel: faux/other\n---\nDo the work.\n`;

	it.each([
		["Explore", "work/.pi/agents/Explore.md"],
		["Plan", "work/.agents/agents/Plan.md"],
		["general-purpose", "work/.pi/agents/general-purpose.md"],
	])("that names a model wins over the sub agent model: %s in %s", async (type, path) => {
		const scene = await startedLead("faux/sub");
		const untouched = BUILT_IN.find((each) => each !== type) as string;
		await scene.write(path, file(type));
		expect((await subAgentOf(scene, type)).model).toBe("other");
		expect((await subAgentOf(scene, untouched)).model, "a type with no file of the work folder").toBe("sub");
	});
});
