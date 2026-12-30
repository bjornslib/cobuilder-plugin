import { describe, expect, it } from "vitest";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { type LaunchOptions, modelListArgv } from "../secret_sharing/team_lead_launch.ts";
import { modelTable, openRouterList, readsOpenRouter } from "../test_support/fake_team_lead_machine.ts";
import { loadOpenModelCheck, type ModelField } from "../test_support/host_config_modules.ts";

// Slice 17, One config file sets the models, and the page edits it: the model check of a save. A fake port answers each command.

const FLASH = "openrouter/mistralai/mistral-5-flash";
const LAUNCH: LaunchOptions = { vaultDir: "/home/lightning/vault", modelKeyEnv: ["OPENROUTER_API_KEY"], envFile: "/home/lightning/.env", piPath: "/home/lightning/pi" };

async function checkWith(o: { pi?: string[]; openRouter?: string[]; launch?: LaunchOptions; env?: Record<string, string>; exit?: number } = {}) {
	const commands: string[][] = [];
	const check = (await loadOpenModelCheck())({
		ports: {
			run: async (argv) => {
				commands.push([...argv]);
				const stdout = readsOpenRouter(argv) ? openRouterList(o.openRouter ?? []) : modelTable(o.pi ?? []);
				return { exitCode: o.exit ?? 0, stdout, stderr: o.exit === undefined ? "" : "connection lost" };
			},
		},
		codingHarness: piHarness,
		...(o.launch === undefined ? {} : { launch: o.launch }),
		env: o.env ?? {},
	});
	return { check, commands };
}

describe.each<ModelField>(["teamLead", "subAgent"])("the check of the %s model", (field) => {
	it("takes a model of the list of the coding harness", async () => {
		const { check } = await checkWith({ pi: ["openrouter/z-ai/glm-5.4"] });
		expect(await check(field, "openrouter/z-ai/glm-5.4")).toBeNull();
	});

	// pi-subagents takes the model of the lead for a sub agent model that the list of Pi lacks, so only the team lead may use the second list.
	it.runIf(field === "teamLead")("takes a model that only the public list of OpenRouter holds", async () => {
		const { check } = await checkWith({ openRouter: ["mistralai/mistral-5-flash"] });
		expect(await check(field, FLASH)).toBeNull();
	});

	it.runIf(field === "subAgent")("refuses a model that only the public list of OpenRouter holds, and names it", async () => {
		const { check } = await checkWith({ openRouter: ["mistralai/mistral-5-flash"] });
		expect(await check(field, FLASH)).toContain(FLASH);
		const listed = await checkWith({ pi: [FLASH] });
		expect(await listed.check(field, FLASH)).toBeNull();
	});

	it("refuses a model that no list holds exactly, and names it", async () => {
		const { check } = await checkWith({ pi: [`${FLASH}-2`, "nvidia/mistralai/mistral-5-flash"], openRouter: ["mistralai/mistral-5"] });
		expect(await check(field, FLASH)).toContain(FLASH);
	});

	it("refuses when the list cannot be read, also with the model in its output", async () => {
		const { check } = await checkWith({ pi: [FLASH], exit: 1 });
		expect(await check(field, FLASH)).toContain(FLASH);
	});

	it("runs the list through the launch with the model keys and no secret", async () => {
		const { check, commands } = await checkWith({ pi: [FLASH], launch: LAUNCH });
		expect(await check(field, FLASH)).toBeNull();
		expect(commands).toEqual([modelListArgv({ ...LAUNCH, codingHarness: piHarness, names: [] })]);
	});

	it("does not ask for a key of this host", async () => {
		const { check } = await checkWith({ pi: ["ollama/x"] });
		expect(await check(field, "ollama/x")).toBeNull();
	});
});

describe("the check of the orchestrator model", () => {
	const KEYS = { nvidia: "NVIDIA_API_KEY", openrouter: "OPENROUTER_API_KEY", ollama: "OLLAMA_API_KEY" };

	it.each(Object.entries(KEYS))("takes a model of %s with %s, and runs no command", async (provider, key) => {
		const { check, commands } = await checkWith({ env: { [key]: "placeholder-key" } });
		expect(await check("orchestrator", `${provider}/some/model`)).toBeNull();
		expect(commands).toEqual([]);
	});

	it.each(Object.entries(KEYS))("refuses a model of %s with no %s, also with the other keys", async (provider, key) => {
		const env = Object.fromEntries(Object.values(KEYS).filter((other) => other !== key).map((other) => [other, "placeholder-key"]));
		const { check } = await checkWith({ env: { ...env, [key]: "" } });
		expect(await check("orchestrator", `${provider}/some/model`)).toContain(provider);
	});

	it("refuses another provider, also with its key and with the model in the team lead list", async () => {
		const { check } = await checkWith({ pi: ["openai/gpt-example"], env: { OPENAI_API_KEY: "placeholder-key", OPENROUTER_API_KEY: "placeholder-key" } });
		expect(await check("orchestrator", "openai/gpt-example")).toContain("openai");
	});
});
