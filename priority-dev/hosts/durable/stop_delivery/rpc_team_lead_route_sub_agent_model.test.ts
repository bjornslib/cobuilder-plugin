import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { teamLeadAgentDir } from "../team_lead_sandbox/team_lead_sandbox.ts";
import { fakeTeamLeadMachine, modelTable, openRouterList, readsOpenRouter } from "../test_support/fake_team_lead_machine.ts";
import { openSandboxFixture, type SandboxFixture } from "../test_support/sandbox_launch_fixture.ts";
import { agentFileModels, each } from "../test_support/sub_agent_launch.ts";
import { createRpcTeamLeadRoute } from "./rpc_team_lead_route.ts";
import type { StartedProcess, TeamLeadRecord, TeamLeadRoute } from "./team_lead_route.ts";

// Slice 19, New team leads start their sub agents on your default model: the argv that the route opens is run by real bash, and the files that
// the started team lead gets are read. An unlisted sub agent model starts nothing.

const SUB = "openrouter/c/sub";

let f: SandboxFixture;

beforeEach(async () => {
	resetOpened();
	f = await openSandboxFixture();
});

afterEach(async () => {
	await f.close();
});

type Start = (task: string, options: { subAgentModel?: string; onStarted?(lead: StartedProcess): Promise<void> }) => Promise<StartedProcess & { subAgentModel?: string }>;

function routeWith(listed: string[] = ["openrouter/some/model", SUB]) {
	const jobsRoot = join(f.dir, "jobs");
	const machine = fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess, false, {
		run: async (argv) => {
			if (argv[0] === "cat") return undefined;
			return { exitCode: 0, stdout: readsOpenRouter(argv) ? openRouterList([]) : modelTable(listed), stderr: "" };
		},
	});
	const route: TeamLeadRoute = createRpcTeamLeadRoute({ machine, codingHarness: piHarness, sessionDir: f.sessionDir, jobsRoot, launch: f.sandboxedLaunchOptions });
	return { route, start: route.start as Start, jobsRoot };
}

/** Run the argv of the process number `at`, and give the models of the agent files that this team lead has then. */
async function filesOfProcess(at: number, sessionFile: string): Promise<Record<string, unknown>> {
	const agentDir = teamLeadAgentDir(sessionFile);
	await rm(join(agentDir, "agents"), { recursive: true, force: true });
	const { argv, cwd } = opened.calls[at]!.options;
	await f.launch([...argv], cwd);
	return agentFileModels(agentDir);
}

describe("a start with a sub agent model", () => {
	it("gives the started team lead the files, records the model, and writes them again at a restart", async () => {
		const { route, start } = routeWith();
		const saved: (StartedProcess & { subAgentModel?: string })[] = [];
		const started = await start("Fix the reader", { subAgentModel: SUB, onStarted: async (lead) => void saved.push(lead) });
		expect(await filesOfProcess(0, started.sessionFile)).toEqual(each(SUB));
		expect([started.subAgentModel, saved[0]?.subAgentModel]).toEqual([SUB, SUB]);
		await route.restart(started.childId);
		expect(await filesOfProcess(1, started.sessionFile)).toEqual(each(SUB));
	});

	it("gives an adopted team lead the model of its record at its restart", async () => {
		const { route, jobsRoot } = routeWith();
		const childId = "team-lead-old";
		const sessionFile = join(jobsRoot, childId, "session", `${childId}.jsonl`);
		const record = { childId, task: "Fix the reader", sessionFile, secrets: [], writable: [], startedAt: 1, subAgentModel: SUB } as TeamLeadRecord;
		await route.adopt!(record);
		await f.launch(["mkdir", "-p", join(jobsRoot, childId, "work"), join(jobsRoot, childId, "session")]);
		await route.restart(childId);
		expect(await filesOfProcess(0, sessionFile)).toEqual(each(SUB));
	});

	it("starts nothing, and names the model, when no list holds it", async () => {
		const { start, jobsRoot } = routeWith(["openrouter/some/model", `${SUB}-2`]);
		const saved: StartedProcess[] = [];
		const before = await readdir(jobsRoot);
		await expect(start("Fix the reader", { subAgentModel: SUB, onStarted: async (lead) => void saved.push(lead) })).rejects.toThrow(new RegExp(`No model list holds ${SUB}(?!-2)`));
		expect(opened.calls).toEqual([]);
		expect(saved).toEqual([]);
		expect(await readdir(jobsRoot)).toEqual(before);
		const listed = await start("Fix the reader", { subAgentModel: `${SUB}-2` });
		expect(await filesOfProcess(0, listed.sessionFile)).toEqual(each(`${SUB}-2`));
	});

	it("leaves the team lead with no agent file when the host names no sub agent model", async () => {
		const { start } = routeWith();
		const plain = await start("Fix the reader", {});
		expect(await filesOfProcess(0, plain.sessionFile)).toEqual({});
		expect("subAgentModel" in plain && plain.subAgentModel).toBeFalsy();
		const named = await start("Fix the writer", { subAgentModel: SUB });
		expect(await filesOfProcess(1, named.sessionFile), "the same route with a model writes them").toEqual(each(SUB));
	});
});
