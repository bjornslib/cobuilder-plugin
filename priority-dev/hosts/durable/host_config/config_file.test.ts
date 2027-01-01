import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type FullConfig, loadParseConfig, loadReadConfig } from "../test_support/host_config_modules.ts";

// Slice 34, A GitHub link of a mapped repo is enough (ADR-0066): the config file of the host, with a closed schema.

const GOOD = "version: 1\nrepo_access:\n  Acme/Site: [API_TOKEN, DB_PASSWORD]\n  acme/tool: []\n";
const ENTRIES = [
	["acme/site", ["API_TOKEN", "DB_PASSWORD"]],
	["acme/tool", []],
];

/** Each bad file, and the word that the cause must name. Each one also holds a good entry, which the bad file must not give. */
const BAD: [string, string, RegExp][] = [
	["an unknown field", `${GOOD}repo_acces: {}\n`, /repo_acces\b/],
	["another version", GOOD.replace("version: 1", "version: 2"), /version/],
	["no version", GOOD.replace("version: 1\n", ""), /version/],
	["a key that is no owner/name", `${GOOD}  only-a-name: []\n`, /only-a-name/],
	["a key that is a link", `${GOOD}  https://github.com/acme/bad: []\n`, /github\.com/],
];

// A bad value can be a pasted secret, so the error names the key and says what is wrong, and never echoes the value.
const PASTED = "github_pat_11AAAA0pastedByMistake";
const BAD_VALUES: [string, string, string][] = [
	["a value that is no list", PASTED, PASTED],
	["a secret name that is no vault name", `[${PASTED}]`, PASTED],
	["a secret word in place of a name", `["secret:${PASTED}"]`, PASTED],
	["a name that is a path", `["../${PASTED}"]`, PASTED],
	["a name that is no text", "[90817263]", "90817263"],
];

/** The message of the error that `run` throws, or "" when it throws none. */
function messageOf(run: () => unknown): string {
	try {
		run();
		return "";
	} catch (error) {
		return (error as Error).message;
	}
}

describe("parseConfig", () => {
	it("reads each repo with its secret names, under its name in lower case", async () => {
		const parseConfig = await loadParseConfig();
		const config = parseConfig(GOOD);
		expect(config.version).toBe(1);
		expect([...config.repoAccess]).toEqual(ENTRIES);
	});

	it.each(BAD)("throws for %s, and names it", async (_what, text, named) => {
		const parseConfig = await loadParseConfig();
		expect(() => parseConfig(text)).toThrow(named);
	});

	it.each(BAD_VALUES)("throws for %s, names the key, and does not echo the value", async (_what, value, secret) => {
		const parseConfig = await loadParseConfig();
		const message = messageOf(() => parseConfig(`${GOOD}  acme/bad: ${value}\n`));
		expect(message).toContain("acme/bad");
		expect(message).not.toContain(secret);
	});

	it("does not echo a line of a file that is no YAML", async () => {
		const parseConfig = await loadParseConfig();
		const message = messageOf(() => parseConfig(`version: 1\nrepo_access:\n  acme/bad: [${PASTED}\n`));
		expect(message).not.toBe("");
		expect(message).not.toContain(PASTED);
	});

	it("reads a file with `version` only: each other part is optional", async () => {
		const parseConfig = await loadParseConfig();
		expect([...parseConfig("version: 1\n").repoAccess]).toEqual([]);
	});

	it("refuses two keys that differ only in letter case, and names the repo", async () => {
		const parseConfig = await loadParseConfig();
		expect(() => parseConfig("version: 1\nrepo_access:\n  acme/site: []\n  Acme/Site: [API_TOKEN]\n")).toThrow(/acme\/site/i);
	});

	it.each([["a list in place of the map", "- version: 1\n"], ["a text", "version 1\n"], ["no YAML", "version: 1\nrepo_access: [\n"]])("throws for %s", async (_what, text) => {
		const parseConfig = await loadParseConfig();
		expect(() => parseConfig(text)).toThrow();
	});
});

describe("readConfig", () => {
	let dir: string;
	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), "config-file-"));
	});
	afterEach(async () => {
		await rm(dir, { recursive: true, force: true });
	});

	const fileWith = async (text: string) => {
		const file = join(dir, "priority.yaml");
		await writeFile(file, text);
		return file;
	};

	it("gives the entries of a good file, with no error", async () => {
		const readConfig = await loadReadConfig();
		const { config, error } = readConfig(await fileWith(GOOD));
		expect([...config.repoAccess]).toEqual(ENTRIES);
		expect(error).toBeUndefined();
	});

	it("gives no entry and no error for a file that does not exist", async () => {
		const readConfig = await loadReadConfig();
		const { config, error } = readConfig(join(dir, "none.yaml"));
		expect([...config.repoAccess]).toEqual([]);
		expect(error).toBeUndefined();
	});

	it("gives no entry of a bad file, also not its good ones, and says the cause", async () => {
		const readConfig = await loadReadConfig();
		const { config, error } = readConfig(await fileWith(`${GOOD}extra_field: 1\n`));
		expect([...config.repoAccess]).toEqual([]);
		expect(error).toMatch(/extra_field/);
	});
});

// Slice 17, One config file sets the models, and the page edits it (ADR-0060): the same parser reads `repos` and `models`.

const FULL = `${GOOD}repos:\n  - Acme/Site\nmodels:\n  orchestrator: ollama/deepseek-v4-pro:0813\n  team_lead: openrouter/mistralai/mistral-5-flash\n  sub_agent: nvidia/a/b\n`;

/** A file with each value of the slice, and the one thing that makes it bad. Each names the field. */
const BAD_MODELS: [string, string, RegExp][] = [
	["an unknown model field", `${FULL}  team_leed: openrouter/a/b\n`, /team_leed/],
	["the camel case name in the file", `${FULL}  teamLead: openrouter/a/b\n`, /teamLead/],
	["a model that is a number", `${GOOD}models:\n  orchestrator: openrouter/a/b\n  team_lead: 7\n`, /team_lead/],
	["a model with no provider", `${GOOD}models:\n  orchestrator: openrouter/a/b\n  sub_agent: glm\n`, /sub_agent/],
	["models that are a list", `${GOOD}models:\n  - openrouter/a/b\n`, /models/],
	["repos that are a map", `${GOOD}repos:\n  acme/site: []\n`, /repos/],
	["a repo that is no owner/name", `${GOOD}repos:\n  - acme/site\n  - only-a-name\n`, /repos/],
	["the limits of a later program", `${FULL}limits:\n  max_orchestrators: 2\n`, /limits/],
];

describe("parseConfig with models and repos", () => {
	const parse = async (text: string) => (await loadParseConfig())(text) as unknown as FullConfig;

	it("reads the three models and the repos, beside repo_access", async () => {
		const config = await parse(FULL);
		expect(config.models).toEqual({ orchestrator: "ollama/deepseek-v4-pro:0813", teamLead: "openrouter/mistralai/mistral-5-flash", subAgent: "nvidia/a/b" });
		expect(config.repos).toEqual(["Acme/Site"]);
		expect([...config.repoAccess]).toEqual(ENTRIES);
	});

	it("leaves out each model that the file does not set, and gives an empty repo list", async () => {
		const config = await parse("version: 1\nmodels:\n  team_lead: openrouter/a/b\n");
		expect(config.models).toEqual({ teamLead: "openrouter/a/b" });
		expect(config.repos).toEqual([]);
		expect((await parse("version: 1\n")).models).toEqual({});
	});

	it.each(BAD_MODELS)("throws for %s, and names the field", async (_what, text, named) => {
		await expect(parse(text)).rejects.toThrow(named);
	});

	it("does not echo a pasted secret in place of a model", async () => {
		const parseConfig = await loadParseConfig();
		const message = messageOf(() => parseConfig(`version: 1\nmodels:\n  team_lead: ${PASTED}\n`));
		expect(message).toContain("team_lead");
		expect(message).not.toContain(PASTED);
	});
});

// S1 Slice 3: models.team_lead_fallbacks in priority.yaml

type ConfigWithFallbacks = FullConfig & { teamLeadFallbacks?: string[] };

const BAD_FALLBACKS: [string, string, RegExp][] = [
	["a non-array string value", "version: 1\nmodels:\n  team_lead_fallbacks: openrouter/a/b\n", /team_lead_fallbacks/],
	["a non-array map value", "version: 1\nmodels:\n  team_lead_fallbacks: {}\n", /team_lead_fallbacks/],
	["a non-string entry", "version: 1\nmodels:\n  team_lead_fallbacks: [42]\n", /team_lead_fallbacks/],
	["an entry without a provider", "version: 1\nmodels:\n  team_lead_fallbacks:\n    - openrouter/a/b\n    - glm\n", /team_lead_fallbacks/],
	["an unknown sibling key under models", "version: 1\nmodels:\n  team_lead_fallbacks:\n    - openrouter/a/b\n  orchestrator_fallbacks:\n    - openrouter/c/d\n", /orchestrator_fallbacks/],
];

const SECRET_FALLBACK = "sk-or-v1-PASTEDsecret998877";

describe("parseConfig with team_lead_fallbacks", () => {
	const parse = async (text: string) => (await loadParseConfig())(text) as unknown as ConfigWithFallbacks;

	it("preserves order and parses valid provider/modelId entries", async () => {
		const config = await parse(
			"version: 1\nmodels:\n  team_lead: openrouter/z-ai/glm-5.4\n  team_lead_fallbacks:\n    -   openrouter/mistralai/mistral-5-flash  \n    - ollama/deepseek-v4-pro:0813\n    - nvidia/meta/llama-3.3-70b-instruct\n",
		);
		expect(config.teamLeadFallbacks).toEqual([
			"openrouter/mistralai/mistral-5-flash",
			"ollama/deepseek-v4-pro:0813",
			"nvidia/meta/llama-3.3-70b-instruct",
		]);
	});

	it("handles an empty or omitted team_lead_fallbacks cleanly", async () => {
		expect((await parse("version: 1\nmodels:\n  team_lead_fallbacks: []\n")).teamLeadFallbacks).toEqual([]);
		expect((await parse("version: 1\nmodels:\n  team_lead_fallbacks: ~\n")).teamLeadFallbacks).toBeUndefined();
		expect((await parse("version: 1\nmodels:\n  team_lead: openrouter/a/b\n")).teamLeadFallbacks).toBeUndefined();
	});

	it.each(BAD_FALLBACKS)("refuses %s and names the field", async (_what, text, named) => {
		await expect(parse(text)).rejects.toThrow(named);
	});

	it.each([
		["a non-array secret", SECRET_FALLBACK, SECRET_FALLBACK],
		["a secret list entry", `[${SECRET_FALLBACK}]`, SECRET_FALLBACK],
		["a GitHub token entry", `[${PASTED}]`, PASTED],
	])("does not echo a pasted secret (%s) in a bad team_lead_fallbacks error", async (_what, value, secret) => {
		const parseConfig = await loadParseConfig();
		const message = messageOf(() => parseConfig(`version: 1\nmodels:\n  team_lead_fallbacks: ${value}\n`));
		expect(message).toContain("team_lead_fallbacks");
		expect(message).not.toContain(secret);
	});
});
