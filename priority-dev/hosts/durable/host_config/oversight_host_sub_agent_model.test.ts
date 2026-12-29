import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Harness } from "@earendil-works/pi-durable";
import { createModels } from "@earendil-works/pi-ai/models";
import { fauxProvider } from "@earendil-works/pi-ai/providers/faux";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { createRpcTeamLeadRoute } from "../stop_delivery/rpc_team_lead_route.ts";
import { startOversightHost } from "../team_lead_oversight/oversight_host.ts";
import { teamLeadAgentDir } from "../team_lead_sandbox/team_lead_sandbox.ts";
import { fakeNotifier } from "../test_support/attention_modules.ts";
import { fakeTeamLeadMachine, modelTable, openRouterList, readsOpenRouter } from "../test_support/fake_team_lead_machine.ts";
import { openSandboxFixture, type SandboxFixture } from "../test_support/sandbox_launch_fixture.ts";
import { agentFileModels, each } from "../test_support/sub_agent_launch.ts";
import { context } from "../test_support/transcript_reader.ts";

// Slice 19, New team leads start their sub agents on your default model, on the real host: the config file, the oversight host, the real route,
// the store, and the real launch script. Only the team lead machine and the models are fakes.

let f: SandboxFixture;
let storeFile: string;
let configFile: string;
const harnesses: Harness[] = [];

beforeEach(async () => {
	resetOpened();
	f = await openSandboxFixture();
	storeFile = join(f.dir, "store.sqlite");
	configFile = join(f.dir, "priority.yaml");
});

afterEach(async () => {
	for (const harness of harnesses.splice(0)) await harness.close(context);
	await f.close();
});

const config = (subAgent: string) => writeFile(configFile, `version: 1\nmodels:\n  sub_agent: ${subAgent}\n`);

async function openHost() {
	const faux = fauxProvider({ provider: "faux", models: [{ id: "scripted" }] });
	const models = createModels();
	models.setProvider(faux.provider);
	const machine = fakeTeamLeadMachine("/work/box", {}, fakeOpenProcess, false, {
		run: async (argv) => {
			if (argv[0] === "cat") return undefined;
			return { exitCode: 0, stdout: readsOpenRouter(argv) ? openRouterList([]) : modelTable(["openrouter/some/model", "openrouter/c/sub", "openrouter/c/later"]), stderr: "" };
		},
	});
	const route = createRpcTeamLeadRoute({ machine, codingHarness: piHarness, sessionDir: f.sessionDir, jobsRoot: join(f.dir, "jobs"), launch: f.sandboxedLaunchOptions });
	const host = await startOversightHost({ storeFile, configFile, model: "faux/scripted", models, route, ports: machine.ports, notifier: (await fakeNotifier(storeFile)).notifier });
	harnesses.push(host.harness);
	return host;
}

async function filesOfProcess(at: number, sessionFile: string): Promise<Record<string, unknown>> {
	const agentDir = teamLeadAgentDir(sessionFile);
	await rm(join(agentDir, "agents"), { recursive: true, force: true });
	const { argv, cwd } = opened.calls[at]!.options;
	await f.launch([...argv], cwd);
	return agentFileModels(agentDir);
}

describe("the sub agent model of the config file", () => {
	it("reaches a new team lead, and a later host run restarts that lead with the model of its start", async () => {
		await config("openrouter/c/sub");
		const first = await openHost();
		const { childId, sessionFile } = await first.startTeamLead("Fix the reader");
		expect(await filesOfProcess(0, sessionFile)).toEqual(each("openrouter/c/sub"));
		await first.harness.close(context);
		harnesses.splice(0);
		await config("openrouter/c/later");
		const second = await openHost();
		await second.restartIfStopped(childId);
		expect(await filesOfProcess(1, sessionFile)).toEqual(each("openrouter/c/sub"));
		const next = await second.startTeamLead("Fix the writer");
		expect(await filesOfProcess(2, next.sessionFile), "a new team lead takes the value of now").toEqual(each("openrouter/c/later"));
	});

	it("starts no team lead, and says the model, when no list holds it", async () => {
		await config("openrouter/c/nowhere");
		const host = await openHost();
		await expect(host.startTeamLead("Fix the reader")).rejects.toThrow("openrouter/c/nowhere");
		expect(opened.calls).toEqual([]);
		expect(host.teamLeads()).toEqual([]);
		await config("openrouter/c/sub");
		const { sessionFile } = await host.startTeamLead("Fix the reader");
		expect(await filesOfProcess(0, sessionFile)).toEqual(each("openrouter/c/sub"));
	});
});
