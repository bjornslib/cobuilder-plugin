import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { type FakeGateway, FAKE_TOKEN, type FakeRun, entryAt, fakeGateway, loadRunScenario, loadWriteReport, type Scripted, type ScriptedOptions, scriptedPorts } from "../test_support/scenario_modules.ts";
import type { Scenario, ScenarioResult } from "./scenario_types.ts";

// Slice 30, E11: runScenario starts a throwaway host with its own port, store, and jobs root, posts the goal, and polls the gateway every 2 s on the
// scripted clock. It stops when the run is done (a team lead exists, the entry count holds for idleSeconds, and no attention item is open), at the time limit,
// or at the cost cap. Then it runs the checks, stops the host, and removes the run, even after a failure. The gateway is a fake on loopback; the ports are scripted.

const PORT = 62700;
const JOBS_ROOT = "/tmp/scenario-jobs-test";
const GOAL = "Write calculator.py and test_calculator.py, run the tests, and report.";
const SECRET = "sk-live-VALUE-1234567890";
const FILES = { "job-1/calculator.py": "def add(a, b): return a + b\n" };

const SCENARIO: Scenario = {
	name: "calculator",
	goal: GOAL,
	secrets: ["API_KEY"],
	expect: [{ fileExists: "calculator.py" }, { toolCalled: "start_team_lead" }, { noEscalation: true }],
	maxCostUsd: 1,
	maxMinutes: 15,
	idleSeconds: 10,
};

/** An orchestrator that started a team lead, and a team lead that has been quiet since its first message. */
function liveRun(): FakeRun {
	return {
		conversations: [
			{
				id: "orch-1",
				kind: "orchestrator",
				title: "Orchestrator",
				entries: [entryAt(1, "input", GOAL, { role: "user" }), entryAt(2, "tool-call", "{}", { role: "assistant", tool: "start_team_lead" }), entryAt(3, "assistant", "Calculator is ready.", { role: "assistant" })],
			},
			{ id: "tl-7", kind: "team-lead", title: "calculator", entries: [entryAt(1, "assistant", "Tests pass.", { role: "assistant" })] },
		],
		attention: [],
	};
}

const gateways: FakeGateway[] = [];
const stores: string[] = [];

afterEach(async () => {
	for (const gateway of gateways.splice(0)) await gateway.close();
	for (const store of stores.splice(0)) {
		await rm(store, { force: true });
		if (dirname(store) !== tmpdir()) await rm(dirname(store), { recursive: true, force: true });
	}
});

type Once = { result: ScenarioResult; gateway: FakeGateway; scripted: Scripted };

/** One run of `s` against a fake gateway over `run`, with scripted ports. The default machine has one job, `job-1`, that holds the calculator file. */
async function runOnce(s: Scenario, run: FakeRun, options: ScriptedOptions = {}): Promise<Once> {
	const gateway = await fakeGateway(run);
	gateways.push(gateway);
	const scripted = scriptedPorts({ url: gateway.url, jobs: ["job-1"], files: FILES, vault: { API_KEY: SECRET }, costs: [0.2], ...options });
	const runScenario = await loadRunScenario();
	const result = await runScenario(s, { jobsRoot: JOBS_ROOT, port: PORT, ports: scripted.ports });
	for (const start of scripted.calls.starts) stores.push(start.storeFile);
	return { result, gateway, scripted };
}

describe("runScenario, a run that is done", () => {
	it("starts one host on its own port, with a store file in a fresh temp folder and the jobs root", async () => {
		const { scripted } = await runOnce(SCENARIO, liveRun());
		expect(scripted.calls.starts).toHaveLength(1);
		const [start] = scripted.calls.starts;
		expect(start?.port).toBe(PORT);
		expect(start?.jobsRoot).toBe(JOBS_ROOT);
		expect(start?.storeFile.startsWith(tmpdir())).toBe(true);
	});

	it("posts the goal once, with one secret line per secret name and the scenario request id", async () => {
		const { gateway } = await runOnce(SCENARIO, liveRun());
		expect(gateway.posted).toHaveLength(1);
		expect(gateway.posted[0]?.body).toEqual({ text: `${GOAL}\nsecret:API_KEY`, requestId: "scenario-calculator" });
		expect(gateway.posted[0]?.auth).toBe(`Bearer ${FAKE_TOKEN}`);
	});

	it("waits for the idle time on the scripted clock, and runs the checks only after it", async () => {
		const { scripted } = await runOnce(SCENARIO, liveRun());
		expect(scripted.calls.sleeps.every((ms) => ms === 2_000)).toBe(true);
		expect(scripted.calls.sleeps.length).toBeGreaterThanOrEqual(5);
		expect(scripted.calls.jobReads.length).toBeGreaterThan(0);
		for (const read of scripted.calls.jobReads) expect(read.at).toBeGreaterThanOrEqual(10_000);
	});

	it("restarts the idle time when a new entry arrives", async () => {
		const run = liveRun();
		let added = false;
		const onTick = (at: number) => {
			if (at < 6_000 || added) return;
			added = true;
			run.conversations[1]?.entries.push(entryAt(2, "assistant", "One more step."));
		};
		const { scripted } = await runOnce(SCENARIO, run, { onTick });
		expect(scripted.calls.jobReads.length).toBeGreaterThan(0);
		for (const read of scripted.calls.jobReads) expect(read.at).toBeGreaterThanOrEqual(16_000);
	});

	it("is not done while an attention item is open", async () => {
		const run = liveRun();
		run.attention = [{ text: "Decide the store" }];
		const onTick = (at: number) => {
			if (at >= 30_000) run.attention = [];
		};
		const { result, scripted } = await runOnce(SCENARIO, run, { onTick });
		expect(result.stopped).toBe("done");
		expect(scripted.calls.jobReads.length).toBeGreaterThan(0);
		for (const read of scripted.calls.jobReads) expect(read.at).toBeGreaterThanOrEqual(30_000);
	});

	it("reports done with the checks, the cost, and the minutes, then stops the host and removes the run", async () => {
		const { result, scripted } = await runOnce(SCENARIO, liveRun());
		expect(result.stopped).toBe("done");
		expect(result.passed).toBe(true);
		expect(result.checks.map((item) => item.check)).toEqual(SCENARIO.expect);
		expect(result.checks.map((item) => item.ok)).toEqual([true, true, true]);
		expect(result.costUsd).toBe(0.2);
		expect(result.minutes).toBeCloseTo(scripted.clock.at / 60_000, 6);
		expect(scripted.calls.stops).toBe(1);
		expect(scripted.calls.removed).toEqual([{ jobsRoot: JOBS_ROOT, storeFile: scripted.calls.starts[0]?.storeFile }]);
	});
});

describe("runScenario, a team lead at work", () => {
	/** The run of `liveRun` with what the host says of its team lead. */
	const runWith = (lastStopAt: number | null, turnRunning: boolean): FakeRun => ({ ...liveRun(), teamLeads: [{ id: "tl-7", lastStopAt, turnRunning }] });

	/** The checks read the job files only after the run is judged done. */
	const judgedAt = (scripted: Scripted): number => Math.min(...scripted.calls.jobReads.map((read) => read.at));

	it("is not done while a team lead has never stopped, also when no entry arrives and no turn shows", async () => {
		const run = runWith(null, false);
		const onTick = (at: number) => {
			if (at >= 30_000) run.teamLeads = [{ id: "tl-7", lastStopAt: 30_000, turnRunning: false }];
		};
		const { result, scripted } = await runOnce(SCENARIO, run, { onTick });
		expect(result.stopped).toBe("done");
		expect(judgedAt(scripted)).toBeGreaterThanOrEqual(38_000);
	});

	it("ends at the time limit when a team lead never stops", async () => {
		const { result } = await runOnce({ ...SCENARIO, maxMinutes: 1 }, runWith(null, true));
		expect(result.stopped).toBe("timeout");
	});

	it("is done after the idle time when the team lead stopped", async () => {
		const { result, scripted } = await runOnce(SCENARIO, runWith(5_000, false));
		expect(result.stopped).toBe("done");
		expect(judgedAt(scripted)).toBeLessThan(20_000);
	});

	it("is not done while a team lead that was steered again works, and counts the idle time from the end of that turn", async () => {
		const run = runWith(5_000, true);
		const onTick = (at: number) => {
			if (at >= 30_000) run.teamLeads = [{ id: "tl-7", lastStopAt: 5_000, turnRunning: false }];
		};
		const { result, scripted } = await runOnce(SCENARIO, run, { onTick });
		expect(result.stopped).toBe("done");
		expect(judgedAt(scripted)).toBeGreaterThanOrEqual(38_000);
	});

	it("is done when the team lead stopped and waits, though the page still shows it as working", async () => {
		const run = liveRun();
		run.teamLeads = [{ id: "tl-7", lastStopAt: 5_000, turnRunning: false, status: "working" } as NonNullable<FakeRun["teamLeads"]>[number]];
		const { result } = await runOnce({ ...SCENARIO, maxMinutes: 1 }, run);
		expect(result.stopped).toBe("done");
	});
});

describe("runScenario, a run that stops", () => {
	it("stops at the time limit when the run is never done, then runs the checks and cleans up", async () => {
		const run = liveRun();
		run.conversations = run.conversations.filter((conversation) => conversation.kind === "orchestrator");
		const { result, scripted } = await runOnce({ ...SCENARIO, maxMinutes: 1, expect: [{ noEscalation: true }] }, run);
		expect(result.stopped).toBe("timeout");
		expect(result.passed).toBe(false);
		expect(result.minutes).toBeGreaterThanOrEqual(1);
		expect(result.checks).toHaveLength(1);
		expect(scripted.calls.stops).toBe(1);
		expect(scripted.calls.removed).toHaveLength(1);
	});

	it("stops at the cost cap before the idle time ends", async () => {
		const { result, scripted } = await runOnce({ ...SCENARIO, maxCostUsd: 1 }, liveRun(), { costs: [0.1, 1.2, 1.5] });
		expect(result.stopped).toBe("cost-cap");
		expect(result.passed).toBe(false);
		expect(result.costUsd).toBeGreaterThanOrEqual(1);
		expect(scripted.clock.at).toBeLessThan(10_000);
		expect(scripted.calls.stops).toBe(1);
	});

	it("gives failed with the error when the host does not start, and still removes the run", async () => {
		const { result, scripted } = await runOnce(SCENARIO, liveRun(), { startError: new Error("port 62700 is in use") });
		expect(result.stopped).toBe("failed");
		expect(result.passed).toBe(false);
		expect(result.error).toContain("port 62700 is in use");
		expect(scripted.calls.removed).toHaveLength(1);
		expect(scripted.calls.jobReads).toHaveLength(0);
	});
});

describe("runScenario, the result", () => {
	it("is not passed when a check fails, and lists the failing check", async () => {
		const { result } = await runOnce(SCENARIO, liveRun(), { files: {} });
		expect(result.stopped).toBe("done");
		expect(result.passed).toBe(false);
		expect(result.checks[0]?.check).toEqual({ fileExists: "calculator.py" });
		expect(result.checks[0]?.ok).toBe(false);
		expect(result.checks[0]?.detail).toContain("calculator.py");
		expect(result.checks[1]?.ok).toBe(true);
	});

	it("keeps a vault value out of the result and out of every report file", async () => {
		const run = liveRun();
		run.conversations[1]?.entries.push(entryAt(2, "assistant", `The key is ${SECRET}`));
		const { result } = await runOnce({ ...SCENARIO, expect: [{ noValue: "API_KEY" }, { noEscalation: true }] }, run);
		expect(result.checks[0]?.ok).toBe(false);
		expect(JSON.stringify(result)).not.toContain(SECRET);
		const dir = await mkdtemp(join(tmpdir(), "scenario-report-"));
		try {
			const { json, markdown } = await (await loadWriteReport())(result, dir);
			expect(await readFile(json, "utf8")).not.toContain(SECRET);
			expect(await readFile(markdown, "utf8")).not.toContain(SECRET);
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
	});

	it("redacts a vault value that a check names in its own detail", async () => {
		const { result } = await runOnce({ ...SCENARIO, expect: [{ messageToEngineer: SECRET }] }, liveRun());
		expect(result.checks[0]?.ok).toBe(false);
		expect(JSON.stringify(result)).not.toContain(SECRET);
	});
});
