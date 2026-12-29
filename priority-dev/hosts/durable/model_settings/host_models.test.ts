import { describe, expect, it } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { exportOf } from "../test_support/host_modules.ts";
import { DEFAULT_MODELS, machineModelSettings, MODEL_VARIABLES, resolveHostModels } from "./host_models.ts";

const portOf = (exitCode: number, stdout: string, calls: (readonly string[])[] = []): ProcessPort => ({
	run: async (argv) => {
		calls.push(argv);
		return { exitCode, stdout, stderr: "" };
	},
});

describe("resolveHostModels", () => {
	it("gives an OpenRouter model for every use when nothing is set", () => {
		const models = resolveHostModels({ env: {} });
		expect(Object.keys(models).sort()).toEqual(Object.keys(MODEL_VARIABLES).sort());
		for (const model of Object.values(models)) expect(model.startsWith("openrouter/")).toBe(true);
	});

	it("takes a flag before the host environment, the host environment before the .env of the machine, and that before the default", () => {
		const models = resolveHostModels({
			flags: { orchestrator: "openrouter/from/flag", inspector: undefined },
			env: { PRIORITY_ORCHESTRATOR_MODEL: "openrouter/from/env", PRIORITY_INSPECTOR_MODEL: "openrouter/from/env", PRIORITY_STOP_READER_MODEL: "" },
			machine: { PRIORITY_ORCHESTRATOR_MODEL: "openrouter/from/machine", PRIORITY_INSPECTOR_MODEL: "openrouter/from/machine", PRIORITY_STOP_READER_MODEL: "ollama/glm-5.4" },
		});
		expect(models).toEqual({ orchestrator: "openrouter/from/flag", inspector: "openrouter/from/env", stopReader: "ollama/glm-5.4", teamLead: DEFAULT_MODELS.teamLead });
	});

	it("refuses a value with no provider, and names the variable", () => {
		expect(() => resolveHostModels({ env: { PRIORITY_TEAM_LEAD_MODEL: "glm-5.4" } })).toThrow(/PRIORITY_TEAM_LEAD_MODEL/);
	});
});

describe("machineModelSettings", () => {
	it("reads only the model lines of the .env of the machine, the last one winning, with export and quotes dropped", async () => {
		const calls: (readonly string[])[] = [];
		const found = await machineModelSettings(portOf(0, 'PRIORITY_TEAM_LEAD_MODEL=openrouter/a/old\nexport PRIORITY_TEAM_LEAD_MODEL="openrouter/a/new"\r\n', calls), "/srv/.env");
		expect(found).toEqual({ PRIORITY_TEAM_LEAD_MODEL: "openrouter/a/new" });
		expect(calls[0]?.at(-1)).toBe("/srv/.env");
		expect(calls[0]).not.toContain("cat");
	});

	it("reads the .env of the home folder when no file is named", async () => {
		const calls: (readonly string[])[] = [];
		await machineModelSettings(portOf(0, "", calls), undefined, "/srv/pdv");
		expect(calls[0]?.at(-1)).toBe("/srv/pdv/.env");
	});

	it("gives nothing when the file holds no model line or does not exist", async () => {
		for (const exitCode of [1, 2]) expect(await machineModelSettings(portOf(exitCode, ""), undefined)).toEqual({});
	});
});

// Slice 17, One config file sets the models, and the page edits it (ADR-0060): the config file comes first, and each value keeps its source.
describe("the models with a config file", () => {
	const CONFIG = { orchestrator: "openrouter/c/orch", teamLead: "openrouter/c/lead", subAgent: "openrouter/c/sub" };
	const EVERY = {
		flags: { orchestrator: "openrouter/f/orch", teamLead: "openrouter/f/lead" },
		env: { PRIORITY_ORCHESTRATOR_MODEL: "openrouter/v/orch", PRIORITY_TEAM_LEAD_MODEL: "openrouter/v/lead" },
		machine: { PRIORITY_ORCHESTRATOR_MODEL: "openrouter/e/orch", PRIORITY_TEAM_LEAD_MODEL: "openrouter/e/lead" },
	};
	type Input = Parameters<typeof resolveHostModels>[0] & { config?: Partial<typeof CONFIG> };
	const sources = async (o: Input) => (await exportOf<(o: Input) => Record<string, { model: string; source: string }>>("../model_settings/host_models.ts", "hostModelSources"))(o);

	it("takes the config value over the flag, the variable, and the .env file", () => {
		const models = resolveHostModels({ ...EVERY, config: CONFIG } as Input);
		expect([models.orchestrator, models.teamLead]).toEqual(["openrouter/c/orch", "openrouter/c/lead"]);
	});

	it.each([
		["config", { ...EVERY, config: CONFIG }, "openrouter/c/lead"],
		["flag", { ...EVERY, config: {} }, "openrouter/f/lead"],
		["variable", { ...EVERY, flags: {} }, "openrouter/v/lead"],
		["env file", { env: {}, machine: EVERY.machine }, "openrouter/e/lead"],
		["default", { env: {} }, DEFAULT_MODELS.teamLead],
	])("names the source %s of a value", async (source, o, model) => {
		expect((await sources(o as Input)).teamLead).toEqual({ model, source });
	});

	it("gives the source of each use on its own", async () => {
		const given = await sources({ config: { teamLead: CONFIG.teamLead }, flags: { inspector: "openrouter/f/i" }, env: {} });
		expect([given.orchestrator?.source, given.inspector?.source, given.teamLead?.source]).toEqual(["default", "flag", "config"]);
	});
});
