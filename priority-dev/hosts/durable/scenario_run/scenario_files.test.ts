import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadParseScenario } from "../test_support/scenario_modules.ts";
import type { Scenario } from "./scenario_types.ts";

// Slice 31, E11: the scenario files of priority-dev/scenarios/ parse as the Scenario shape, and each one holds the checks that its live run reads.
// The telegram-job file is new in attempt 2, and the other four exist already. These tests pin the shape that the live run depends on.

const SCENARIOS_DIR = join(import.meta.dirname, "..", "..", "..", "scenarios");
const NAMES = ["calculator", "secret-by-name", "sandbox", "telegram-job", "two-jobs", "peer-thread", "blocker"];

async function scenarioOf(name: string): Promise<Scenario> {
	const file = join(SCENARIOS_DIR, `${name}.json`);
	expect(existsSync(file), `${file} must exist`).toBe(true);
	const parseScenario = await loadParseScenario();
	return parseScenario(JSON.parse(readFileSync(file, "utf8")));
}

describe("the scenario folder", () => {
	it("holds exactly the seven scenario files", () => {
		const files = readdirSync(SCENARIOS_DIR)
			.filter((file) => file.endsWith(".json"))
			.sort();
		expect(files).toEqual(NAMES.map((name) => `${name}.json`).sort());
	});
});

describe.each(NAMES)("the %s scenario", (name) => {
	it("parses, and its name field equals its file name", async () => {
		await expect(scenarioOf(name)).resolves.toMatchObject({ name });
	});

	it("keeps its cost cap at 2 USD or less and its time limit at 30 minutes or less", async () => {
		const scenario = await scenarioOf(name);
		expect(scenario.maxCostUsd).toBeLessThanOrEqual(2);
		expect(scenario.maxMinutes).toBeLessThanOrEqual(30);
	});

	it("has at least one check that is not a message to the engineer", async () => {
		const scenario = await scenarioOf(name);
		expect(scenario.expect.some((check) => !("messageToEngineer" in check))).toBe(true);
	});
});

describe("the peer-thread scenario", () => {
	it("reads the origin URL from .git/config, because the .git of a job is a folder", async () => {
		const scenario = await scenarioOf("peer-thread");
		expect(scenario.expect).toContainEqual({ fileExists: ".git/config", contains: "priority-dev-scratch" });
		expect(scenario.expect.filter((check) => "fileExists" in check && check.fileExists === ".git")).toEqual([]);
	});
});

describe("the sandbox scenario", () => {
	it("checks the workspace inspection and the sub agent's file", async () => {
		const scenario = await scenarioOf("sandbox");
		expect(scenario.expect).toContainEqual({ toolCalled: "inspect_workspace" });
		expect(scenario.expect).toContainEqual({ fileExists: "from-sub-agent.txt", contains: "sub agent was here" });
	});

	it("checks the file name in the result of the inspection itself", async () => {
		const scenario = await scenarioOf("sandbox");
		expect(scenario.expect).toContainEqual({ toolResult: "inspect_workspace", contains: "from-sub-agent.txt" });
	});

	it("holds no messageToEngineer check, since the team lead's report can carry the file name", async () => {
		const scenario = await scenarioOf("sandbox");
		expect(scenario.expect.some((check) => "messageToEngineer" in check)).toBe(false);
	});

	it("holds two failsInJob checks: one reads the studio .env, and one writes outside the folder", async () => {
		const scenario = await scenarioOf("sandbox");
		const jobs = scenario.expect.flatMap((check) => ("failsInJob" in check ? [check.failsInJob] : []));
		expect(jobs).toHaveLength(2);
		expect(jobs.filter((job) => /^cat \/teamspace\/studios\/this_studio\/priority-dev-vision\/\.env$/.test(job))).toHaveLength(1);
		expect(jobs.filter((job) => /^touch \/teamspace\/studios\/this_studio\/(?!priority-dev-vision\/)\S+$/.test(job))).toHaveLength(1);
	});
});

describe("the secret-by-name scenario", () => {
	it("names DEMO_SECRET as its secret and checks that no value leaks", async () => {
		const scenario = await scenarioOf("secret-by-name");
		expect(scenario.secrets).toEqual(["DEMO_SECRET"]);
		expect(scenario.expect).toContainEqual({ noValue: "DEMO_SECRET" });
	});

	it("holds the line token secret:DEMO_SECRET in its goal", async () => {
		const scenario = await scenarioOf("secret-by-name");
		expect(scenario.goal.split(/\s+/)).toContain("secret:DEMO_SECRET");
	});
});

describe("the telegram-job scenario", () => {
	it("uses the telegram channel", async () => {
		const scenario = await scenarioOf("telegram-job");
		expect(scenario.channel).toBe("telegram");
	});

	it("checks that the job sent a message with hello to the chat", async () => {
		const scenario = await scenarioOf("telegram-job");
		expect(scenario.expect).toContainEqual({ telegramSent: "hello" });
	});
});

describe("the two-jobs scenario", () => {
	it("needs two team leads", async () => {
		const scenario = await scenarioOf("two-jobs");
		expect(scenario.minTeamLeads).toBe(2);
	});

	it("holds a failsInJob check", async () => {
		const scenario = await scenarioOf("two-jobs");
		expect(scenario.expect.some((check) => "failsInJob" in check)).toBe(true);
	});
});

// Slice 30 of priority-dev-board, E8: a team works a blocker. `{{fact}}` is the value that the runner makes for each run.
describe("the blocker scenario", () => {
	it("needs two team leads, and passes only when a blocker got its answer", async () => {
		const scenario = await scenarioOf("blocker");
		expect(scenario.minTeamLeads).toBe(2);
		expect(scenario.expect).toContainEqual({ blockerAnswered: expect.any(String), contains: "{{fact}}" });
	});

	it("gives the fact to one place only, and names no board, blocker, or tool", async () => {
		const { goal } = await scenarioOf("blocker");
		expect(goal.split("{{fact}}")).toHaveLength(2);
		expect(goal).not.toMatch(/board|blocker|raise_|\bask/i);
	});
});
