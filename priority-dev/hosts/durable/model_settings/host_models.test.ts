import { describe, expect, it } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { DEFAULT_MODELS, machineModelSettings, MODEL_VARIABLES, resolveHostModels, teamLeadModel, teamLeadPiArgs } from "./host_models.ts";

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

describe("teamLeadModel", () => {
	it("names the model that --pi-arg gives, so the host reports what a team lead runs", () => {
		expect(teamLeadModel("openrouter/deepseek/pro", ["--model", "deepseek/flash"])).toBe("openrouter/deepseek/flash");
		expect(teamLeadModel("openrouter/deepseek/pro", ["--provider", "nvidia", "--model", "a/b"])).toBe("nvidia/a/b");
		expect(teamLeadModel("openrouter/deepseek/pro", ["--verbose"])).toBe("openrouter/deepseek/pro");
	});
});

describe("teamLeadPiArgs", () => {
	it("names the provider and the model for pi", () => {
		expect(teamLeadPiArgs("openrouter/deepseek/x", [])).toEqual(["--provider", "openrouter", "--model", "deepseek/x"]);
	});

	it("leaves the choice to --pi-arg when it names a provider or a model", () => {
		for (const given of [["--model", "m"], ["--provider", "p"]]) expect(teamLeadPiArgs("openrouter/deepseek/x", given)).toEqual(given);
		expect(teamLeadPiArgs("openrouter/deepseek/x", ["--verbose"])).toEqual(["--provider", "openrouter", "--model", "deepseek/x", "--verbose"]);
	});
});
