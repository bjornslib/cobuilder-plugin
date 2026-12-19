import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadParseScenario } from "../test_support/scenario_modules.ts";

// Slice 30, E11: parseScenario reads one scenario file. It accepts the Scenario shape of scenario_types.ts and names the bad field when it refuses.
// The calculator scenario is the one file of the live proof (priority-dev/scenarios/calculator.json).

const GOOD = {
	name: "calculator",
	goal: "Write calculator.py and test_calculator.py, run the tests, and report.",
	secrets: ["API_KEY"],
	expect: [{ fileExists: "calculator.py" }, { toolCalled: "start_team_lead" }, { noEscalation: true }],
	maxCostUsd: 1,
	maxMinutes: 15,
};

const CALCULATOR_FILE = join(import.meta.dirname, "..", "..", "..", "scenarios", "calculator.json");

describe("parseScenario", () => {
	it("accepts a good scenario and gives it back unchanged", async () => {
		const parseScenario = await loadParseScenario();
		expect(parseScenario(GOOD)).toEqual(GOOD);
	});

	it("accepts the optional fields when they are given", async () => {
		const parseScenario = await loadParseScenario();
		const value = { ...GOOD, idleSeconds: 60, minTeamLeads: 2 };
		expect(parseScenario(value)).toEqual(value);
	});

	it.each([
		["a name with a capital letter", { name: "Calc" }, /name/],
		["a name with a space", { name: "calc test" }, /name/],
		["an empty goal", { goal: "" }, /goal/],
		["an empty expect list", { expect: [] }, /expect/],
		["a check with two keys", { expect: [{ fileExists: "a.py", toolCalled: "start_team_lead" }] }, /expect/],
		["a check with no key", { expect: [{}] }, /expect/],
		["a check with an unknown key", { expect: [{ fileExist: "a.py" }] }, /expect/],
		["a zero cost cap", { maxCostUsd: 0 }, /maxCostUsd/],
		["a negative cost cap", { maxCostUsd: -1 }, /maxCostUsd/],
		["a cost cap that is a string", { maxCostUsd: "1" }, /maxCostUsd/],
		["a zero time limit", { maxMinutes: 0 }, /maxMinutes/],
		["a secret name in lower case", { secrets: ["api_key"] }, /secrets/],
		["a secret name that starts with a digit", { secrets: ["1KEY"] }, /secrets/],
		["an unknown channel", { channel: "email" }, /channel.*telegram/],
		["an empty telegramSent pattern", { expect: [{ telegramSent: "" }] }, /expect\[0\].*non-empty/],
		["a toolResult check with no contains", { expect: [{ toolResult: "inspect_workspace" }] }, /contains/],
		["a toolResult check with an empty contains", { expect: [{ toolResult: "inspect_workspace", contains: "" }] }, /contains/],
		["an empty toolResult tool name", { expect: [{ toolResult: "", contains: "from-sub-agent.txt" }] }, /expect\[0\].*non-empty/],
		["a toolResult check with a second check key", { expect: [{ toolResult: "inspect_workspace", contains: "x", toolCalled: "inspect_workspace" }] }, /expect/],
	])("rejects %s and names the field", async (_label, change, field) => {
		const parseScenario = await loadParseScenario();
		expect(() => parseScenario({ ...GOOD, ...change })).toThrow(field);
	});

	it("accepts the web channel", async () => {
		const parseScenario = await loadParseScenario();
		expect(parseScenario({ ...GOOD, channel: "web" })).toEqual({ ...GOOD, channel: "web" });
	});

	it("accepts the telegram channel with a telegramSent check", async () => {
		const parseScenario = await loadParseScenario();
		const value = { ...GOOD, channel: "telegram", expect: [{ telegramSent: "hello" }] };
		expect(parseScenario(value)).toEqual(value);
	});

	it("accepts a toolResult check with its tool and its text", async () => {
		const parseScenario = await loadParseScenario();
		const value = { ...GOOD, expect: [{ toolResult: "inspect_workspace", contains: "from-sub-agent.txt" }] };
		expect(() => parseScenario(value)).not.toThrow();
		expect(parseScenario(value)).toEqual(value);
	});

	it("rejects a value that is not an object", async () => {
		const parseScenario = await loadParseScenario();
		expect(() => parseScenario(null)).toThrow(Error);
	});
});

describe("the calculator scenario file", () => {
	it("is the live proof: it parses with its goal, its checks, and its limits", async () => {
		const parseScenario = await loadParseScenario();
		expect(existsSync(CALCULATOR_FILE), `${CALCULATOR_FILE} must exist`).toBe(true);
		const scenario = parseScenario(JSON.parse(readFileSync(CALCULATOR_FILE, "utf8")));
		expect(scenario.name).toBe("calculator");
		expect(scenario.goal).toBe(
			"Start one team lead with this task: write calculator.py with add, subtract, multiply, divide functions and a pytest file test_calculator.py, run the tests, and report.",
		);
		expect(scenario.expect).toEqual([{ fileExists: "calculator.py" }, { fileExists: "test_calculator.py" }, { toolCalled: "start_team_lead" }, { noEscalation: true }]);
		expect(scenario.maxCostUsd).toBe(1);
		expect(scenario.maxMinutes).toBe(15);
	});
});
