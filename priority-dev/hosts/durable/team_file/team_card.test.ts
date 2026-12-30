import { describe, expect, it } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { piHarness } from "../coding_harness/pi/pi_harness.ts";
import { emptyConfig } from "../host_config/config_file.ts";
import { type TeamCardDeps, teamCards } from "./team_card.ts";

// openrig-borrowings slice 31: the card of a team file, its hash, and the one confirm that the hash allows.

const FILE = `version: 1
name: fix-one-test
description: Fixes one test.
goal: Fix the failing test and show the output.
repo: acme/app
secrets: [NPM_TOKEN]
teamLead: {provider: openrouter, model: z-ai/glm}
`;
const PLAIN = "version: 1\nname: fix-one-test\ngoal: Fix the failing test.\n";
const LISTED = "openrouter z-ai/glm 128K\nopenrouter z-ai/other 128K\n";

const listPort = (output = LISTED): ProcessPort => ({ run: async () => ({ exitCode: 0, stdout: output, stderr: "" }) });

function deps(over: Partial<TeamCardDeps> = {}): TeamCardDeps {
	return { ports: listPort(), codingHarness: piHarness, vault: true, repos: true, readConfig: () => undefined, redact: (text) => text, ...over };
}

const configWith = (teamLead: string, repos: string[] = []) => () => ({ config: { ...emptyConfig(), repos, models: { teamLead } } });

describe("the card of a team file", () => {
	it("shows the goal, the repo, the token, each secret, and the model of the file", async () => {
		const card = await teamCards(deps()).card(FILE);
		expect(card).toMatchObject({
			name: "fix-one-test",
			description: "Fixes one test.",
			goal: "Fix the failing test and show the output.",
			repo: "acme/app",
			token: "GITHUB_PERSONAL_ACCESS_TOKEN",
			secrets: ["NPM_TOKEN"],
			model: "openrouter/z-ai/glm",
			modelFrom: "team file",
		});
		expect(card.hash).toMatch(/^[0-9a-f]{64}$/);
	});

	it("takes the model of the config file, and names the host when neither file names one", async () => {
		const fromConfig = await teamCards(deps({ readConfig: configWith("openrouter/z-ai/other") })).card(PLAIN);
		expect(fromConfig).toMatchObject({ repo: null, token: null, secrets: [], model: "openrouter/z-ai/other", modelFrom: "config" });
		expect(await teamCards(deps()).card(PLAIN)).toMatchObject({ model: null, modelFrom: "host" });
	});

	it("takes the model of the team file when the config file names another one", async () => {
		const card = await teamCards(deps({ readConfig: configWith("openrouter/z-ai/other") })).card(FILE);
		expect(card).toMatchObject({ model: "openrouter/z-ai/glm", modelFrom: "team file" });
	});

	it.each([
		["repo", "repo: acme/app", "repo: acme/other"],
		["secret list", "secrets: [NPM_TOKEN]", "secrets: [NPM_TOKEN, API_TOKEN]"],
	])("has another hash when only the %s changes", async (_case, from, to) => {
		const cards = teamCards(deps());
		expect((await cards.card(FILE.replace(from, to))).hash).not.toBe((await cards.card(FILE)).hash);
	});

	it("has another hash for another text and for another model", async () => {
		const cards = teamCards(deps());
		const first = await cards.card(PLAIN);
		expect((await cards.card(`${PLAIN}# a comment\n`)).hash).not.toBe(first.hash);
		expect((await teamCards(deps({ readConfig: configWith("openrouter/z-ai/other") })).card(PLAIN)).hash).not.toBe(first.hash);
	});

	it.each([
		["no vault for its secrets", deps({ vault: false }), FILE, /vault/],
		["no repos root", deps({ repos: false }), FILE, /repos/],
		["a repo outside the list", deps({ readConfig: configWith("openrouter/z-ai/glm", ["acme/other"]) }), FILE, /repo list refuses acme\/app/],
		["a model that no list holds", deps({ ports: listPort("openrouter z-ai/other 1K\n"), codingHarness: { ...piHarness, providerListCommand: () => undefined } }), FILE, /openrouter\/z-ai\/glm/],
		["a goal that the redactor would change", deps({ redact: (text) => text.replace("failing", "[secret]") }), PLAIN, /secret/],
	])("refuses a card with %s", async (_case, options, text, reason) => {
		await expect(teamCards(options).card(text)).rejects.toThrow(reason);
	});
});

describe("a confirm of a card", () => {
	it("gives the job of the card once", async () => {
		const cards = teamCards(deps());
		const { hash } = await cards.card(FILE);
		expect(await cards.confirm(FILE, hash)).toEqual({ name: "fix-one-test", goal: "Fix the failing test and show the output.", secrets: ["NPM_TOKEN"], repo: { owner: "acme", name: "app" }, model: "openrouter/z-ai/glm" });
		await expect(cards.confirm(FILE, hash)).rejects.toThrow(/hash/);
	});

	it("gives one job to two confirms at once", async () => {
		const cards = teamCards(deps());
		const { hash } = await cards.card(PLAIN);
		const results = await Promise.allSettled([cards.confirm(PLAIN, hash), cards.confirm(PLAIN, hash)]);
		expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
	});

	it("refuses a hash of no card, a changed text, and a changed model", async () => {
		let model = "openrouter/z-ai/glm";
		const cards = teamCards(deps({ readConfig: () => ({ config: { ...emptyConfig(), models: { teamLead: model } } }) }));
		await expect(cards.confirm(PLAIN, "0".repeat(64))).rejects.toThrow(/hash/);
		const first = await cards.card(PLAIN);
		await expect(cards.confirm(`${PLAIN}# changed\n`, first.hash)).rejects.toThrow(/hash/);
		const second = await cards.card(PLAIN);
		model = "openrouter/z-ai/other";
		await expect(cards.confirm(PLAIN, second.hash)).rejects.toThrow(/hash/);
	});
});
