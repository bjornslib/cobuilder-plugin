import { lstat, mkdir, readdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { teamLeadAgentDir } from "../team_lead_sandbox/team_lead_sandbox.ts";
import { openSandboxFixture, type SandboxFixture } from "../test_support/sandbox_launch_fixture.ts";
import { agentFileModels, each, launchLead, leadArgvWith } from "../test_support/sub_agent_launch.ts";
import { teamLeadArgv } from "./team_lead_launch.ts";

// Slice 19, New team leads start their sub agents on your default model: the real launch script writes one agent type file for each built-in
// sub agent type into the agent folder of the lead, which the lead can write in.

let f: SandboxFixture;

beforeEach(async () => {
	f = await openSandboxFixture();
});

afterEach(async () => {
	await f.close();
});

describe("the agent type files of a team lead", () => {
	it("name the sub agent model for each built-in type, and each start writes them again", async () => {
		const agentDir = await launchLead(f, "openrouter/c/sub");
		expect(await agentFileModels(agentDir)).toEqual(each("openrouter/c/sub"));
		await writeFile(join(agentDir, "agents", "Explore.md"), "---\nmodel: openrouter/the/lead-wrote-this\n---\n");
		await launchLead(f, "openrouter/c/next");
		expect(await agentFileModels(agentDir)).toEqual(each("openrouter/c/next"));
	});

	it.each([
		["no sub agent model", undefined],
		["an empty sub agent model", ""],
	])("are not there with %s, and the argv is the same as before", async (_case, model) => {
		const options = { ...f.sandboxedLaunchOptions, names: [], sessionFile: f.sessionFile, workDir: f.workDir, codingHarness: piHarness };
		expect(leadArgvWith(f, model)).toEqual(teamLeadArgv(options));
		expect(await agentFileModels(await launchLead(f, model))).toEqual({});
		expect(await agentFileModels(await launchLead(f, "openrouter/c/sub")), "the same launch with a model writes them").toEqual(each("openrouter/c/sub"));
	});

	it("are not part of a team lead with no board, whose model keys stay where they were", async () => {
		const options = { ...f.launchOptions, names: [], sessionFile: f.sessionFile };
		const withModel = { ...options, subAgentModel: "openrouter/c/sub" };
		expect(teamLeadArgv(withModel)).toEqual(teamLeadArgv(options));
		expect(await agentFileModels(await launchLead(f, "openrouter/c/sub")), "a lead with a board gets them").toEqual(each("openrouter/c/sub"));
	});
});

describe("a link that the team lead left in its agent folder", () => {
	const VICTIM = "---\nmodel: openrouter/victim/model\n---\nthe file of another\n";

	/** A folder outside every folder of the lead, with a file that the host must not write. */
	async function outside() {
		const folder = join(f.dir, "outside");
		await mkdir(folder, { recursive: true });
		const file = join(folder, "Explore.md");
		await writeFile(file, VICTIM);
		return { folder, file };
	}

	it.each([
		["the agents folder", async (agents: string, target: { folder: string; file: string }) => symlink(target.folder, agents)],
		["one agent file", async (agents: string, target: { folder: string; file: string }) => (await mkdir(agents), symlink(target.file, join(agents, "Explore.md")))],
	])("is not followed: %s", async (_what, plant) => {
		const target = await outside();
		const agents = join(teamLeadAgentDir(f.sessionFile), "agents");
		await mkdir(teamLeadAgentDir(f.sessionFile), { recursive: true });
		await plant(agents, target);
		const agentDir = await launchLead(f, "openrouter/c/sub");
		expect(await readFile(target.file, "utf8")).toBe(VICTIM);
		expect(await readdir(target.folder), "nothing new outside").toEqual(["Explore.md"]);
		expect((await lstat(agents)).isSymbolicLink()).toBe(false);
		expect((await lstat(join(agents, "Explore.md"))).isSymbolicLink()).toBe(false);
		expect(await agentFileModels(agentDir)).toEqual(each("openrouter/c/sub"));
	});
});
