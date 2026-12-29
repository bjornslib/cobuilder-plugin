import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadParseConfig, loadReadConfig } from "../test_support/host_config_modules.ts";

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
	["a value that is no list", `${GOOD}  acme/bad: API_TOKEN\n`, /acme\/bad|API_TOKEN/],
	["a secret name that is no vault name", `${GOOD}  acme/bad: [api_token]\n`, /api_token/],
	["a secret word in place of a name", `${GOOD}  acme/bad: ["secret:API_TOKEN"]\n`, /secret:API_TOKEN/],
	["a name that is a path", `${GOOD}  acme/bad: ["../API_TOKEN"]\n`, /\.\.\/API_TOKEN/],
	["a name that is no text", `${GOOD}  acme/bad: [42]\n`, /42|acme\/bad/],
	["a key that is no owner/name", `${GOOD}  only-a-name: []\n`, /only-a-name/],
	["a key that is a link", `${GOOD}  https://github.com/acme/bad: []\n`, /github\.com/],
];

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
