import { describe, expect, it } from "vitest";
import { loadAssertRepoListed, loadParseConfig, type ConfigRead } from "../test_support/host_config_modules.ts";

// Slice 18, The repo list limits which repos a task may name: `assertRepoListed(read, repo)`. An empty list limits nothing, a repo of
// `repo_access` counts as listed (ADR-0066), and a bad file refuses every repo.

const LIST = "version: 1\nrepos:\n  - Acme/Site\n  - acme/web.app\nrepo_access:\n  Acme/Tools: [API_TOKEN]\n";

const repo = (full: string) => {
	const [owner = "", name = ""] = full.split("/");
	return { owner, name };
};

async function check(text: string, full: string, error?: string) {
	const [assertRepoListed, parseConfig] = [await loadAssertRepoListed(), await loadParseConfig()];
	const read: ConfigRead = { config: parseConfig(text) as ConfigRead["config"], hash: "h", ...(error === undefined ? {} : { error }) };
	return () => assertRepoListed(read, repo(full));
}

describe("assertRepoListed", () => {
	it.each(["Acme/Site", "acme/site", "ACME/SITE", "acme/WEB.APP", "acme/tools", "ACME/Tools"])("takes %s: listed, or in repo_access", async (full) => {
		expect(await check(LIST, full)).not.toThrow();
	});

	it.each(["acme/other", "acme/sit", "acme/site-2", "acme/site.evil", "evil/site", "cme/site", "acme/webXapp", "acme/tool"])("refuses %s, and names it and the repo list", async (full) => {
		const refused = await check(LIST, full);
		expect(refused).toThrow(/repo list/i);
		expect(refused).toThrow(new RegExp(full.replaceAll(".", "\\."), "i"));
	});

	it.each([
		["no repos field", "version: 1\n"],
		["an empty list", "version: 1\nrepos: []\n"],
		["a repos field with no value", "version: 1\nrepos:\n"],
		["repo_access and no list", "version: 1\nrepo_access:\n  acme/tools: []\n"],
	])("limits nothing with %s", async (_what, text) => {
		expect(await check(text, "acme/other")).not.toThrow();
	});

	it("refuses every repo of a bad file, and says the cause", async () => {
		// The read of a bad file holds no list, so an empty list must not be read as "no limit".
		const refused = await check("version: 1\n", "acme/site", "priority.yaml: Unknown field repoz");
		expect(refused).toThrow("priority.yaml: Unknown field repoz");
	});
});
