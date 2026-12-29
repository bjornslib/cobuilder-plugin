import { dirname } from "node:path/posix";
import { describe, expect, it } from "vitest";
import type { LeadStart } from "../coding_harness.ts";
import { piHarness } from "./pi_harness.ts";

const SESSION = "/sessions/lead.jsonl";
const AGENT_DIR = "/agents/lead";
const EXTENSION = "/agents/lead/extensions/priority-board.ts";
const MODEL = "openrouter/deepseek/x";

const ROLE = "The role of this lead.";
const start = (overrides: Partial<LeadStart> = {}): LeadStart => ({ sessionFile: SESSION, agentDir: AGENT_DIR, model: MODEL, extraArgs: [], sandboxed: false, board: false, rolePrompt: ROLE, ...overrides }) as LeadStart;

describe("piHarness.leadCommand argv", () => {
	it("starts a plain lead with the provider and model flags", () => {
		expect(piHarness.leadCommand(start()).args).toEqual(["--mode", "rpc", "--session", SESSION, "--provider", "openrouter", "--model", "deepseek/x"]);
	});

	it("loads the board extension of the lead for a board lead", () => {
		const command = piHarness.leadCommand(start({ board: true }));
		const routing = `${dirname(EXTENSION)}/openrouter-routing.ts`;
		expect(command.args).toEqual(["--mode", "rpc", "--session", SESSION, "-e", EXTENSION, "-e", routing, "--provider", "openrouter", "--model", "deepseek/x"]);
		expect(command.files.map((file) => file.path)).toContain(routing);
	});

	it.each([{ board: true }, { board: true, sandboxed: true }])("returns the role prompt as one more file beside the extension (%o)", (overrides) => {
		const command = piHarness.leadCommand(start(overrides));
		expect(command.files).toContainEqual({ path: EXTENSION, text: expect.any(String) });
		const others = command.files.filter((file) => !file.path.endsWith(".ts"));
		expect(others).toEqual([{ path: expect.any(String), text: ROLE }]);
		expect(dirname(others[0]!.path)).toBe(dirname(EXTENSION));
		// Pi loads each .ts and .js file of that folder as an extension.
		expect(others[0]!.path).not.toMatch(/\.(ts|js)$/);
		expect(command.args).not.toContain(others[0]!.path);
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
	it("drops the model flags of the extra arguments, so a lead runs the model that the host chose", () => {
		const extraArgs = ["--provider", "p", "--verbose", "--model", "m", "--models", "a,b"];
		expect(piHarness.leadCommand(start({ extraArgs })).args).toEqual(["--mode", "rpc", "--session", SESSION, "--provider", "openrouter", "--model", "deepseek/x", "--verbose", "--models", "a,b"]);
	});

	it("keeps the model flags of the extra arguments for an empty model", () => {
		expect(piHarness.leadCommand(start({ model: "", extraArgs: ["--model", "m"] })).args).toEqual(["--mode", "rpc", "--session", SESSION, "--model", "m"]);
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
