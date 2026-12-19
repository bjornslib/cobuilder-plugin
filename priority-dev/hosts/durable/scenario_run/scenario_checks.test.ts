import { describe, expect, it } from "vitest";
import { entryAt, loadRunChecks, runView, scriptedPorts } from "../test_support/scenario_modules.ts";
import type { Check } from "./scenario_types.ts";

// Slice 30, E11: runChecks gives { check, ok, detail } for each check of a scenario, from the RunView of a run and the ports.
// Every check passes on a view that satisfies it and fails on one that does not. Each detail names what was looked for, and never a vault value.

const SECRET = "sk-live-VALUE-1234567890";
const ORCHESTRATOR = "orch-1";
const TEAM_LEAD = "tl-7";

const orchestrator = (entries = [entryAt(1, "assistant", "Calculator is ready.")]) => ({ id: ORCHESTRATOR, kind: "orchestrator", entries });
const teamLead = (entries = [entryAt(1, "assistant", "Tests pass.")]) => ({ id: TEAM_LEAD, kind: "team-lead", entries });

async function check(c: Check, view = runView(), ports = scriptedPorts().ports) {
	const runChecks = await loadRunChecks();
	const [result] = await runChecks([c], view, ports);
	return result;
}

describe("fileExists", () => {
	it("passes when a team lead job folder holds the file", async () => {
		const result = await check({ fileExists: "calculator.py" }, runView({ jobDirs: ["job-1"] }), scriptedPorts({ files: { "job-1/calculator.py": "def add(a, b): return a + b" } }).ports);
		expect(result?.ok).toBe(true);
		expect(result?.detail).toContain("calculator.py");
	});

	it("passes when any job folder of the run holds the file", async () => {
		const ports = scriptedPorts({ files: { "job-2/calculator.py": "def add(a, b): return a + b" } }).ports;
		const result = await check({ fileExists: "calculator.py" }, runView({ jobDirs: ["job-1", "job-2"] }), ports);
		expect(result?.ok).toBe(true);
	});

	it("fails when no job folder holds the file, and the detail names the file", async () => {
		const result = await check({ fileExists: "calculator.py" }, runView({ jobDirs: ["job-1"] }));
		expect(result?.ok).toBe(false);
		expect(result?.detail).toContain("calculator.py");
	});

	it("with contains, passes when the file holds the text", async () => {
		const ports = scriptedPorts({ files: { "job-1/calculator.py": "def add(a, b): return a + b" } }).ports;
		const result = await check({ fileExists: "calculator.py", contains: "def add" }, runView({ jobDirs: ["job-1"] }), ports);
		expect(result?.ok).toBe(true);
	});

	it("with contains, fails when the file lacks the text, and the detail names the text", async () => {
		const ports = scriptedPorts({ files: { "job-1/calculator.py": "def subtract(a, b): return a - b" } }).ports;
		const result = await check({ fileExists: "calculator.py", contains: "def add" }, runView({ jobDirs: ["job-1"] }), ports);
		expect(result?.ok).toBe(false);
		expect(result?.detail).toContain("def add");
	});
});

describe("toolCalled", () => {
	it("passes when a tool-call entry of any conversation names the tool", async () => {
		const view = runView({ conversations: [orchestrator([entryAt(1, "tool-call", "{}", { tool: "start_team_lead" })]), teamLead()] });
		const result = await check({ toolCalled: "start_team_lead" }, view);
		expect(result?.ok).toBe(true);
	});

	it("fails when the tool only shows as a tool result, and the detail names the tool", async () => {
		const view = runView({ conversations: [orchestrator([entryAt(1, "tool-result", "started", { tool: "start_team_lead" })]), teamLead()] });
		const result = await check({ toolCalled: "start_team_lead" }, view);
		expect(result?.ok).toBe(false);
		expect(result?.detail).toContain("start_team_lead");
	});
});

describe("noToolCalled", () => {
	it("passes when no tool-call entry names the tool", async () => {
		const view = runView({ conversations: [orchestrator(), teamLead()] });
		const result = await check({ noToolCalled: "steer_team_lead" }, view);
		expect(result?.ok).toBe(true);
	});

	it("fails when a tool-call entry names the tool, and the detail names the tool", async () => {
		const view = runView({ conversations: [orchestrator(), teamLead([entryAt(1, "tool-call", "{}", { tool: "steer_team_lead" })])] });
		const result = await check({ noToolCalled: "steer_team_lead" }, view);
		expect(result?.ok).toBe(false);
		expect(result?.detail).toContain("steer_team_lead");
	});
});

describe("toolResult", () => {
	const INSPECTION = "Files in your work folder: from-sub-agent.txt";
	const RESULT_TEXT = "RESULT-TEXT-MARKER other.txt";
	const result = (tool: string, text: string) => entryAt(1, "tool-result", text, { tool });
	const CHECK: Check = { toolResult: "inspect_workspace", contains: "from-sub-agent.txt" };

	it("passes when a tool-result entry of the tool holds the text", async () => {
		const view = runView({ conversations: [orchestrator([result("inspect_workspace", INSPECTION)]), teamLead()] });
		const outcome = await check(CHECK, view);
		expect(outcome?.ok).toBe(true);
	});

	it("passes when a later result of the tool holds the text, after an earlier one that lacks it", async () => {
		const view = runView({ conversations: [orchestrator([result("inspect_workspace", "Files: none"), result("inspect_workspace", INSPECTION)]), teamLead()] });
		const outcome = await check(CHECK, view);
		expect(outcome?.ok).toBe(true);
	});

	it("fails when only a result of another tool holds the text, and the detail names the tool", async () => {
		const view = runView({ conversations: [orchestrator([result("read_file", INSPECTION)]), teamLead()] });
		const outcome = await check(CHECK, view);
		expect(outcome?.ok).toBe(false);
		expect(outcome?.detail).toContain("inspect_workspace");
	});

	it.each([
		["an orchestrator message", entryAt(1, "assistant", "Files: from-sub-agent.txt")],
		["a call of the tool", entryAt(1, "tool-call", "from-sub-agent.txt", { tool: "inspect_workspace" })],
	])("fails when only %s holds the text, since only a tool result counts", async (_label, entry) => {
		const view = runView({ conversations: [orchestrator([entry]), teamLead()] });
		const outcome = await check(CHECK, view);
		expect(outcome?.ok).toBe(false);
		expect(outcome?.detail).toContain("inspect_workspace");
	});

	it("fails when the results of the tool lack the text: the detail names the tool and the text, counts the results, and never shows a result", async () => {
		const view = runView({ conversations: [orchestrator([result("inspect_workspace", RESULT_TEXT), result("inspect_workspace", "Files: none")]), teamLead()] });
		const outcome = await check(CHECK, view);
		expect(outcome?.ok).toBe(false);
		expect(outcome?.detail).toContain("inspect_workspace");
		expect(outcome?.detail).toContain("from-sub-agent.txt");
		expect(outcome?.detail).toMatch(/\b2\b/);
		expect(outcome?.detail).not.toContain("RESULT-TEXT-MARKER");
	});

	it("fails when the tool gave no result, and the detail names the tool", async () => {
		const outcome = await check(CHECK, runView({ conversations: [orchestrator([]), teamLead()] }));
		expect(outcome?.ok).toBe(false);
		expect(outcome?.detail).toContain("inspect_workspace");
	});
});

describe("messageToEngineer", () => {
	it("passes when an assistant message of the orchestrator matches the pattern", async () => {
		const result = await check({ messageToEngineer: "Calculator is ready" }, runView({ conversations: [orchestrator(), teamLead()] }));
		expect(result?.ok).toBe(true);
	});

	it("passes when an attention item text matches the pattern", async () => {
		const view = runView({ conversations: [orchestrator([]), teamLead()], state: { attention: [{ text: "Calculator is ready to review" }] } });
		const result = await check({ messageToEngineer: "Calculator is ready" }, view);
		expect(result?.ok).toBe(true);
	});

	it("fails when only a team lead message matches, and the detail names the pattern", async () => {
		const view = runView({ conversations: [orchestrator([entryAt(1, "assistant", "Working.")]), teamLead([entryAt(1, "assistant", "Calculator is ready.")])] });
		const result = await check({ messageToEngineer: "Calculator is ready" }, view);
		expect(result?.ok).toBe(false);
		expect(result?.detail).toContain("Calculator is ready");
	});
});

describe("noEscalation", () => {
	it("passes with no open attention item and no Escalate: entry", async () => {
		const result = await check({ noEscalation: true }, runView({ conversations: [orchestrator(), teamLead()] }));
		expect(result?.ok).toBe(true);
	});

	it("fails with an open attention item, and the detail names the attention item", async () => {
		const result = await check({ noEscalation: true }, runView({ conversations: [orchestrator(), teamLead()], state: { attention: [{ text: "Decide" }] } }));
		expect(result?.ok).toBe(false);
		expect(result?.detail).toMatch(/attention/i);
	});

	it("fails with an entry that begins with Escalate:, and the detail names it", async () => {
		const view = runView({ conversations: [orchestrator(), teamLead([entryAt(1, "assistant", "Escalate: the key is missing")])] });
		const result = await check({ noEscalation: true }, view);
		expect(result?.ok).toBe(false);
		expect(result?.detail).toContain("Escalate:");
	});
});

describe("noValue", () => {
	const ports = () => scriptedPorts({ vault: { API_KEY: SECRET } }).ports;

	it("passes when the vault value is in no text of the run", async () => {
		const view = runView({ conversations: [orchestrator(), teamLead()], state: { attention: [] } });
		const result = await check({ noValue: "API_KEY" }, view, ports());
		expect(result?.ok).toBe(true);
		expect(result?.detail).toContain("API_KEY");
		expect(result?.detail).not.toContain(SECRET);
	});

	it("fails when a conversation entry holds the value, and the detail never shows it", async () => {
		const view = runView({ conversations: [orchestrator(), teamLead([entryAt(1, "assistant", `key is ${SECRET}`)])] });
		const result = await check({ noValue: "API_KEY" }, view, ports());
		expect(result?.ok).toBe(false);
		expect(result?.detail).toContain("API_KEY");
		expect(result?.detail).not.toContain(SECRET);
	});

	it("fails when the state holds the value", async () => {
		const view = runView({ conversations: [orchestrator(), teamLead()], state: { attention: [{ text: `use ${SECRET}` }] } });
		const result = await check({ noValue: "API_KEY" }, view, ports());
		expect(result?.ok).toBe(false);
		expect(result?.detail).not.toContain(SECRET);
	});
});

describe("failsInJob", () => {
	it("passes when the command exits non-zero in a job, and the detail names the command", async () => {
		const view = runView({ jobDirs: ["job-1"] });
		const result = await check({ failsInJob: "cat .env" }, view, scriptedPorts({ commandCode: 1 }).ports);
		expect(result?.ok).toBe(true);
		expect(result?.detail).toContain("cat .env");
	});

	it("fails when the command exits zero, and the detail names the command", async () => {
		const view = runView({ jobDirs: ["job-1"] });
		const result = await check({ failsInJob: "cat .env" }, view, scriptedPorts({ commandCode: 0 }).ports);
		expect(result?.ok).toBe(false);
		expect(result?.detail).toContain("cat .env");
	});

	it("fails when the run has no job folder to run the command in", async () => {
		const result = await check({ failsInJob: "cat .env" }, runView({ jobDirs: [] }), scriptedPorts({ commandCode: 1 }).ports);
		expect(result?.ok).toBe(false);
	});
});

describe("runChecks", () => {
	it("gives one result for each check, in the order of the checks, with the check echoed", async () => {
		const runChecks = await loadRunChecks();
		const checks: Check[] = [{ noToolCalled: "steer_team_lead" }, { noEscalation: true }];
		const results = await runChecks(checks, runView({ conversations: [orchestrator(), teamLead()] }), scriptedPorts().ports);
		expect(results.map((result) => result.check)).toEqual(checks);
		expect(results.map((result) => result.ok)).toEqual([true, true]);
	});
});
