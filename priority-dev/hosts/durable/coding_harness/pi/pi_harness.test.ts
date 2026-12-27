import { describe, expect, it } from "vitest";
import type { LeadStart } from "../coding_harness.ts";
import { piHarness } from "./pi_harness.ts";

const SESSION = "/sessions/lead.jsonl";
const AGENT_DIR = "/agents/lead";
const EXTENSION = "/agents/lead/extensions/priority-board.ts";
const MODEL = "openrouter/deepseek/x";

const start = (overrides: Partial<LeadStart> = {}): LeadStart => ({ sessionFile: SESSION, agentDir: AGENT_DIR, model: MODEL, extraArgs: [], sandboxed: false, board: false, ...overrides });

describe("piHarness.leadCommand argv", () => {
	it("starts a plain lead with the provider and model flags", () => {
		expect(piHarness.leadCommand(start()).args).toEqual(["--mode", "rpc", "--session", SESSION, "--provider", "openrouter", "--model", "deepseek/x"]);
	});

	it("loads the board extension of the lead for a board lead, and writes that one file", () => {
		const command = piHarness.leadCommand(start({ board: true }));
		expect(command.args).toEqual(["--mode", "rpc", "--session", SESSION, "-e", EXTENSION, "--provider", "openrouter", "--model", "deepseek/x"]);
		expect(command.files).toEqual([{ path: EXTENSION, text: expect.any(String) }]);
	});

	it("gives a sandboxed lead only the read tools, with no board extension", () => {
		expect(piHarness.leadCommand(start({ sandboxed: true })).args).toEqual([
			"--mode",
			"rpc",
			"--session",
			SESSION,
			"--tools",
			"+grep,+find,+ls",
			"--provider",
			"openrouter",
			"--model",
			"deepseek/x",
		]);
	});

	it("writes no file for a plain lead", () => {
		expect(piHarness.leadCommand(start()).files).toEqual([]);
	});
});

describe("piHarness.leadCommand model flags", () => {
	it("leaves the choice to the extra arguments when they name a model", () => {
		expect(piHarness.leadCommand(start({ extraArgs: ["--model", "m"] })).args).toEqual(["--mode", "rpc", "--session", SESSION, "--model", "m"]);
	});

	it("leaves the choice to the extra arguments when they name a provider", () => {
		expect(piHarness.leadCommand(start({ extraArgs: ["--provider", "p"] })).args).toEqual(["--mode", "rpc", "--session", SESSION, "--provider", "p"]);
	});

	it("puts other extra arguments after the model flags", () => {
		expect(piHarness.leadCommand(start({ extraArgs: ["--verbose"] })).args).toEqual([
			"--mode",
			"rpc",
			"--session",
			SESSION,
			"--provider",
			"openrouter",
			"--model",
			"deepseek/x",
			"--verbose",
		]);
	});

	it("gives no model flags for an empty model", () => {
		expect(piHarness.leadCommand(start({ model: "" })).args).toEqual(["--mode", "rpc", "--session", SESSION]);
	});

	it("keeps the extra arguments for an empty model", () => {
		expect(piHarness.leadCommand(start({ model: "", extraArgs: ["--verbose"] })).args).toEqual(["--mode", "rpc", "--session", SESSION, "--verbose"]);
	});
});
