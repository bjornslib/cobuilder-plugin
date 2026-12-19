import { rm } from "node:fs/promises";
import { dirname } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { quoteTeamLeadData } from "../stop_delivery/team_lead_data_quote.ts";
import { type FakeGateway, type FakeRun, entryAt, fakeGateway, loadRunScenario, scriptedPorts } from "../test_support/scenario_modules.ts";
import { childReading } from "../test_support/stop_delivery_modules.ts";
import type { Scenario } from "./scenario_types.ts";

// Slice 32, E11: a scenario run gives its recording: the team-lead stops that the orchestrator got, in order, and the tool calls that it made. The
// vault values of the scenario are removed from the recording, as from the rest of the result.

const SECRET = "sk-live-VALUE-1234567890";
const GOAL = "Write calculator.py and report.";
const SCENARIO: Scenario = {
	name: "recorded",
	goal: GOAL,
	secrets: ["API_KEY"],
	expect: [{ toolCalled: "start_team_lead" }],
	maxCostUsd: 1,
	maxMinutes: 15,
	idleSeconds: 10,
};

const gateways: FakeGateway[] = [];
const stores: string[] = [];

afterEach(async () => {
	for (const gateway of gateways.splice(0)) await gateway.close();
	for (const store of stores.splice(0)) await rm(dirname(store), { recursive: true, force: true });
});

/** A run whose orchestrator started a team lead, got the stop `stopText` of it, and whose team lead is quiet. */
function runWithStop(stopText: string): FakeRun {
	return {
		conversations: [
			{
				id: "orch-1",
				kind: "orchestrator",
				title: "Orchestrator",
				entries: [
					entryAt(1, "input", GOAL, { role: "user" }),
					entryAt(2, "tool-call", "{}", { role: "assistant", tool: "start_team_lead" }),
					entryAt(3, "input", stopText, { role: "user" }),
					entryAt(4, "assistant", "Stop noted.", { role: "assistant" }),
				],
			},
			{ id: "tl-7", kind: "team-lead", title: "calculator", entries: [entryAt(1, "assistant", "Tests pass.", { role: "assistant" })] },
		],
		attention: [],
	};
}

/** The run of `SCENARIO` against a fake gateway over `run`, with the scripted ports and the vault `API_KEY`. */
async function runRecorded(run: FakeRun) {
	const gateway = await fakeGateway(run);
	gateways.push(gateway);
	const scripted = scriptedPorts({ url: gateway.url, jobs: [], vault: { API_KEY: SECRET }, costs: [0.2] });
	const runScenario = await loadRunScenario();
	const result = await runScenario(SCENARIO, { jobsRoot: "/tmp/scenario-jobs-recording", port: 62710, ports: scripted.ports });
	for (const start of scripted.calls.starts) stores.push(start.storeFile);
	return result;
}

describe("runScenario, the recording of a run", () => {
	it("gives the team-lead stops of the orchestrator in order, and its tool calls", async () => {
		const stopText = quoteTeamLeadData(childReading({ childId: "tl-7" }));
		const result = await runRecorded(runWithStop(stopText));
		expect(result.recording).toEqual({
			name: "recorded",
			goal: GOAL,
			stops: [{ childId: "tl-7", text: stopText }],
			toolCalls: ["start_team_lead"],
		});
	});

	it("holds no vault value in the recording", async () => {
		const stopText = quoteTeamLeadData(childReading({ childId: "tl-7", lastResponse: `the key is ${SECRET}` }));
		const result = await runRecorded(runWithStop(stopText));
		expect(JSON.stringify(result.recording)).not.toContain(SECRET);
		expect(result.recording?.stops[0]?.text).toContain("[redacted]");
	});
});
