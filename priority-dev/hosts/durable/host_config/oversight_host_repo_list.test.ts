import { describe, expect, it } from "vitest";
import * as fakeProcesses from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { failureOf, heldStartScene, processes, type StartArgs } from "../test_support/held_start_scene.ts";

// Slice 18, The repo list limits which repos a task may name: the real oversight host, route, and web gateway. An unlisted repo starts
// nothing and opens no held start. The list also counts at the time of a press.

const SCENE = { timeout: 40_000 };
const TASK = "Fix the failing test.";
const LIST = "version: 1\nrepos:\n  - Acme/Site\n";
const MAPPED = `${LIST}repo_access:\n  Acme/Tools: [API_TOKEN]\n`;
const scene = heldStartScene(fakeProcesses);

async function openWith(config: string) {
	const o = await scene.open();
	await o.writeConfig(config);
	return o;
}

type Scene = Awaited<ReturnType<typeof openWith>>;

async function expectNoStartAndNoItem(o: Scene, result: string) {
	expect(result).toContain("started: none");
	expect(await o.grants(), "no held start").toEqual([]);
	expect(processes()).toBe(0);
	expect(o.cloned()).toEqual([]);
	expect(await o.startDocuments()).toBe(0);
}

async function expectRefused(o: Scene, result: string, repo = "acme/other") {
	await expectNoStartAndNoItem(o, result);
	expect(failureOf(result)).toMatch(/repo list/i);
	expect(failureOf(result).toLowerCase()).toContain(repo);
}

describe("a task that names a repo outside the list", SCENE, () => {
	it.each<[string, string, StartArgs]>([
		["his message names it", "fix repo:acme/other.", { task: `${TASK} repo:acme/other` }],
		["his message does not name it", "fix it.", { task: `${TASK} repo:acme/other` }],
		["a link in `repo`", "fix https://github.com/acme/other", { task: TASK, repo: "https://github.com/ACME/Other.git" }],
		["an ssh link in `repo`", "fix it.", { task: TASK, repo: "git@github.com:acme/other.git" }],
		["a name that begins like a listed one", "fix repo:acme/site-evil.", { task: `${TASK} repo:acme/site-evil` }],
	])("starts nothing and says why when %s", async (_what, words, call) => {
		const o = await openWith(LIST);
		const [result] = await o.say(words, call);
		await expectRefused(o, result!, call.task.includes("evil") ? "acme/site-evil" : "acme/other");
	});

	it("says the repo list, not the vault, also for a secret that the vault does not hold", async () => {
		const o = await openWith(LIST);
		const [result] = await o.say("fix repo:acme/other.", { task: `${TASK} repo:acme/other secret:NO_SUCH_KEY` });
		await expectRefused(o, result!);
		expect(failureOf(result!)).not.toContain("NO_SUCH_KEY");
	});

	it("is refused also from startTeamLead of the host", async () => {
		const o = await openWith(LIST);
		await expect(o.host.startTeamLead(`${TASK} repo:acme/other`)).rejects.toThrow(/repo list/i);
		expect(processes()).toBe(0);
		expect(o.cloned()).toEqual([]);
		await o.host.startTeamLead(`${TASK} repo:acme/site`);
		expect(processes()).toBe(1);
	});
});

describe("a repo of the list", SCENE, () => {
	it.each<[string, StartArgs]>([
		["the word in other letters", { task: `${TASK} repo:ACME/site` }],
		["an https link", { task: TASK, repo: "https://github.com/acme/SITE.git" }],
		["an ssh link", { task: TASK, repo: "ssh://git@github.com/acme/site" }],
	])("starts when his message names it, given as %s", async (_what, call) => {
		const o = await openWith(LIST);
		const [result] = await o.say("fix repo:Acme/Site.", call);
		expect(result).toMatch(/^started: team-lead-/m);
		expect(o.cloned()).toEqual(["https://github.com/acme/site.git"]);
	});

	it("still needs his message or his press: the list gives nothing", async () => {
		const o = await openWith(LIST);
		const [result] = await o.say("fix it.", { task: `${TASK} repo:acme/site` });
		expect(result).toContain("started: none");
		expect(processes()).toBe(0);
		expect(o.cloned()).toEqual([]);
		const item = await o.grant();
		expect(item.grant.repo?.toLowerCase()).toBe("acme/site");
		expect(await o.press(item.actionHash, "allow")).toBe("sent");
		expect(processes()).toBe(1);
	});

	it("leaves a task with no repo alone", async () => {
		const o = await openWith(LIST);
		const [result] = await o.say("fix it.", { task: TASK });
		expect(result).toMatch(/^started: team-lead-/m);
	});
});

describe("a repo of repo_access that the list does not hold", SCENE, () => {
	it("counts as listed, and his link starts it", async () => {
		const o = await openWith(MAPPED);
		const [result] = await o.say("fix https://github.com/acme/tools", { task: TASK, repo: "acme/tools" });
		expect(result).toMatch(/^started: team-lead-/m);
		expect(processes()).toBe(1);
	});

	it("still needs his message or his press", async () => {
		const o = await openWith(MAPPED);
		await o.say("fix it.", { task: TASK, repo: "acme/tools" });
		expect(processes()).toBe(0);
		expect((await o.grant()).grant.repo?.toLowerCase()).toBe("acme/tools");
	});
});

describe("no list", SCENE, () => {
	it.each([
		["no repos field", "version: 1\n"],
		["an empty list", "version: 1\nrepos: []\n"],
	])("limits nothing with %s", async (_what, config) => {
		const o = await openWith(config);
		const [result] = await o.say("fix repo:acme/other.", { task: `${TASK} repo:acme/other` });
		expect(result).toMatch(/^started: team-lead-/m);
	});
});

describe("a config file that cannot be read", SCENE, () => {
	const BAD: [string, (o: Scene) => Promise<void>][] = [
		["an unknown field", (o) => o.writeConfig(`${LIST}repoz: []\n`)],
		["no YAML", (o) => o.writeConfig("version: 1\nrepos: [\n")],
		["a half-written empty file", (o) => o.writeConfig("")],
		["a link in the list", (o) => o.writeConfig("version: 1\nrepos:\n  - https://github.com/acme/site\n")],
		["a folder in its place", (o) => o.breakConfig()],
	];

	it.each(BAD)("refuses each repo task, also one that his message names, with %s", async (_what, spoil) => {
		const o = await scene.open();
		await spoil(o);
		const [named, unnamed] = await o.say("fix repo:acme/site.", { task: `${TASK} repo:acme/site` }, { task: `${TASK} repo:acme/other` });
		for (const result of [named!, unnamed!]) {
			await expectNoStartAndNoItem(o, result);
			expect(failureOf(result)).toContain("priority.yaml");
		}
		// Positive control: a task with no repo still starts.
		const [plain] = await o.say("fix it.", { task: TASK });
		expect(plain).toMatch(/^started: team-lead-/m);
	});
});

describe("the list at the time of the press", SCENE, () => {
	async function held(config: string, repo = "acme/site") {
		const o = await openWith(config);
		await o.say("fix it.", { task: `${TASK} repo:${repo}` });
		return { o, item: await o.grant() };
	}

	it.each([
		["the list no longer holds the repo", "version: 1\nrepos:\n  - acme/other\n", /repo list/i],
		["the file turned bad", `${LIST}repoz: []\n`, /repoz/],
	])("starts nothing and says why when %s, and a press works once the list holds it again", async (_what, changed, cause) => {
		const { o, item } = await held(LIST);
		await o.writeConfig(changed);
		expect(await o.press(item.actionHash, "allow")).toBe("error");
		expect(processes()).toBe(0);
		expect(o.cloned()).toEqual([]);
		expect((await o.grant()).reason).toMatch(cause);
		await o.writeConfig(LIST);
		expect(await o.press(item.actionHash, "allow")).toBe("sent");
		expect(processes()).toBe(1);
	});

	it("limits a start that was held with no list, when a list came in between", async () => {
		const { o, item } = await held("version: 1\n", "acme/other");
		await o.writeConfig(LIST);
		expect(await o.press(item.actionHash, "allow")).toBe("error");
		expect(processes()).toBe(0);
		expect((await o.grant()).reason).toMatch(/repo list/i);
	});

	it("opens no second item for a repeat after the repo left the list", async () => {
		const { o, item } = await held(LIST);
		await o.writeConfig("version: 1\nrepos:\n  - acme/other\n");
		const [again] = await o.say("go on.", { task: `${TASK} repo:acme/site` }, { task: `Again. ${TASK} repo:acme/site` });
		expect(failureOf(again!)).toMatch(/repo list/i);
		expect((await o.grants()).map((open) => open.actionHash)).toEqual([item.actionHash]);
	});
});

describe("a list that the page saves", SCENE, () => {
	const ACCESS = "repo_access:\n  Acme/Tools: [API_TOKEN]\n";

	it("goes to the file and limits the next task, and an emptied list limits nothing", async () => {
		const o = await openWith(`# the file of the studio\nversion: 1\n${ACCESS}`);
		const saved = await o.saveSettings({ models: {}, repos: ["acme/site"] });
		expect(saved.status).toBe(200);
		expect(saved.body.settings?.repos).toEqual(["acme/site"]);
		const text = await o.configText();
		for (const kept of ["# the file of the studio", "- acme/site", "Acme/Tools"]) expect(text).toContain(kept);
		const [refused] = await o.say("fix repo:acme/other.", { task: `${TASK} repo:acme/other` });
		await expectRefused(o, refused!);
		expect((await o.saveSettings({ models: {}, repos: [] })).body.settings?.repos).toEqual([]);
		const [started] = await o.say("fix repo:acme/other.", { task: `${TASK} repo:acme/other` });
		expect(started).toMatch(/^started: team-lead-/m);
	});

	it("keeps the list of the file for a save with no `repos`", async () => {
		const o = await openWith(LIST);
		expect((await o.saveSettings({ models: {} })).status).toBe(200);
		expect(await o.configText()).toBe(LIST);
	});

	it.each([
		["no list", "acme/site"],
		["a link", ["https://github.com/acme/site"]],
		["a name with no owner", ["site"]],
		["no text", [7]],
		["null", null],
	])("refuses `repos` that is %s, names it, and writes nothing", async (_what, repos) => {
		const o = await openWith(LIST);
		const refused = await o.saveSettings({ models: {}, repos });
		expect(refused.status).toBe(400);
		expect(refused.body.error).toContain("repos");
		expect(await o.configText()).toBe(LIST);
	});
});
