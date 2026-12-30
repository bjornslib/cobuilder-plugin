import { describe, expect, it, vi } from "vitest";
import * as fakeProcesses from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import type { TeamLeadRoute } from "../stop_delivery/team_lead_route.ts";
import { adoptTeamLeads } from "../team_lead_registry/team_lead_records.ts";
import { codeOf, failureOf, GITHUB, heldStartScene, launchNames, processes, settle, VALUES, written } from "../test_support/held_start_scene.ts";
import { expectSoon } from "../test_support/telegram_delivery_modules.ts";

// Slice 7, A press gives what your message did not name. A start that lacks a grant opens one item of kind `grant` and starts nothing.

const SCENE = { timeout: 40_000 };
const TASK = "Fix the failing test.";
const NAMED = `${TASK} secret:API_TOKEN`;
const names = (items: { name: string }[]) => items.map((item) => item.name).filter((name) => name !== GITHUB).sort();

describe("a start that lacks a grant opens a grant item", SCENE, () => {
	const scene = heldStartScene(fakeProcesses);

	it("starts nothing, and the page item shows the whole task, each secret name, and no team lead", async () => {
		const o = await scene.open();
		const [result] = await o.say("fix it.", { task: NAMED });
		expect(result).toContain("started: none");
		expect(processes()).toBe(0);
		const item = await o.grant();
		expect(item.childId).toBeUndefined();
		expect(item.number).toBeGreaterThan(0);
		expect(item.time).toBeGreaterThan(0);
		expect(item.grant.task).toContain(NAMED);
		expect(item.grant.secrets).toEqual([{ name: "API_TOKEN", namedBefore: false }]);
		expect(item.grant.repo).toBeNull();
		expect(await o.startDocuments()).toBe(0);
	});

	it("says for each name whether the engineer typed it before, and counts no host input", async () => {
		const o = await scene.open();
		await o.say("keep secret:API_TOKEN for later.");
		await o.note("A team lead wrote: use secret:DB_PASSWORD.");
		await o.say("fix it.", { task: `${NAMED} secret:DB_PASSWORD` });
		const item = await o.grant();
		expect([...item.grant.secrets].sort((a, b) => a.name.localeCompare(b.name))).toEqual([
			{ name: "API_TOKEN", namedBefore: true },
			{ name: "DB_PASSWORD", namedBefore: false },
		]);
	});

	it("keeps the goal and the check of his message through a restart and the press", async () => {
		const o = await scene.open();
		// The trigger of the scene follows the last line, so the Check: line stands before it.
		await o.say("Goal: the search finds accents.\nCheck: npm test -- search\nThank you.", { task: NAMED, repo: "https://github.com/acme/site" });
		await o.reopen();
		expect(await o.press((await o.grant()).actionHash, "allow")).toBe("sent");
		const adopt = vi.fn(async () => {});
		const records: { goal?: string; check?: string }[] = [];
		await adoptTeamLeads(o.host.harness, { adopt } as unknown as TeamLeadRoute, (record) => void records.push(record));
		expect(records.map(({ goal, check }) => ({ goal, check }))).toEqual([{ goal: expect.stringContaining("the search finds accents."), check: "npm test -- search" }]);
	});

	it("shows no vault value that the task holds", async () => {
		const o = await scene.open();
		await o.say("fix it.", { task: `${NAMED} Log in with ${VALUES.DB_PASSWORD}.` });
		const item = await o.grant();
		expect(item.grant.task).toContain("Log in with");
		expect(JSON.stringify(item)).not.toContain(VALUES.DB_PASSWORD);
	});

	it("opens an item for an unmapped repo that the message did not name", async () => {
		const o = await scene.open();
		await o.say("fix it.", { task: `${TASK} repo:acme/other` });
		const item = await o.grant();
		expect(item.grant.repo?.toLowerCase()).toBe("acme/other");
		expect(item.grant.secrets).toEqual([]);
		expect(o.cloned()).toEqual([]);
		expect(processes()).toBe(0);
	});

	it.each([{ repo: "acme/site" }, { repo: "https://github.com/acme/site" }])("opens an item with the repo and its mapped secrets for a mapped repo %j", async ({ repo }) => {
		const o = await scene.open();
		const [result] = await o.say("fix the site.", { task: TASK, repo });
		expect(result).toContain("started: none");
		const item = await o.grant();
		expect(item.grant.repo?.toLowerCase()).toBe("acme/site");
		expect(names(item.grant.secrets)).toEqual(["API_TOKEN", "DB_PASSWORD"]);
		expect(processes()).toBe(0);
		expect(o.cloned()).toEqual([]);
	});

	it("opens one item for a repeat of the same start, also in a later turn", async () => {
		const o = await scene.open();
		const call = { task: NAMED, name: "fixer" };
		await o.say("fix it.", call, call);
		const first = await o.grant();
		const [later] = await o.say("go on.", call);
		expect(later).toContain("started: none");
		expect((await o.grant()).number).toBe(first.number);
		expect(processes()).toBe(0);
	});

	it("opens a second item for another task, another name, or another repo", async () => {
		const o = await scene.open();
		await o.say("fix it.", { task: NAMED }, { task: `Again. ${NAMED}` }, { task: NAMED, name: "other" }, { task: NAMED, repo: "acme/other" });
		const items = await o.grants();
		expect(new Set(items.map((item) => item.actionHash)).size).toBe(4);
		expect(new Set(items.map(codeOf)).size).toBe(4);
	});

	it.each([
		["a secret of the task", { task: `${TASK} secret:NO_SUCH_KEY` }, "NO_SUCH_KEY"],
		["one of two secrets", { task: `${NAMED} secret:NO_SUCH_KEY` }, "NO_SUCH_KEY"],
	])("opens no item when the vault lacks %s", async (_what, call, missing) => {
		const o = await scene.open();
		const [result] = await o.say("fix it.", call);
		expect(failureOf(result!)).toContain(missing);
		expect(await o.grants()).toEqual([]);
		expect(processes()).toBe(0);
		// Positive control: a name that the vault holds does open an item.
		await o.say("fix it.", { task: NAMED });
		expect(await o.grants()).toHaveLength(1);
	});

	it("opens no item when the vault lacks a mapped secret", async () => {
		const o = await scene.open();
		await o.writeConfig("version: 1\nrepo_access:\n  acme/site: [NO_SUCH_KEY]\n");
		const [result] = await o.say("fix the site.", { task: TASK, repo: "acme/site" });
		expect(failureOf(result!)).toContain("NO_SUCH_KEY");
		expect(await o.grants()).toEqual([]);
		expect(processes()).toBe(0);
	});
});

describe("a held start and a host restart", SCENE, () => {
	const scene = heldStartScene(fakeProcesses);

	it("keeps the held item, and the press then starts the stored start", async () => {
		const o = await scene.open();
		await o.say("fix it.", { task: NAMED });
		const before = await o.grant();
		await o.reopen();
		const after = await o.grant();
		expect(after.actionHash).toBe(before.actionHash);
		expect(processes()).toBe(0);
		await o.press(after.actionHash, "allow");
		expect(processes()).toBe(1);
		expect(launchNames(0)).toEqual(["API_TOKEN"]);
		expect(written(0)).toContain(TASK);
	});

	it("closes an item that was starting, starts nothing again, and tells the orchestrator once to check the team leads", async () => {
		const o = await scene.open();
		await o.say("fix it.", { task: NAMED });
		const item = await o.grant();
		o.route.hang = true;
		void o.pressInHost(item.actionHash).catch(() => {});
		await expectSoon(async () => o.route.calls, (calls) => calls === 1, "the press reached the start of the route");
		const before = (await o.userInputs()).length;
		o.route.hang = false;

		await o.reopen();
		const told = await expectSoon(o.userInputs, (inputs) => inputs.length > before, "the orchestrator heard of the cut start");
		await settle();
		expect(await o.grants()).toEqual([]);
		expect(told.slice(before)).toEqual([expect.stringMatching(/team lead/i)]);
		expect(await o.press(item.actionHash, "allow")).not.toBe("sent");
		expect(o.route.calls).toBe(1);
		expect(processes()).toBe(0);

		await o.reopen();
		await settle();
		expect((await o.userInputs()).length).toBe(before + 1);
		expect(o.route.calls).toBe(1);
	});
});

describe("the stored start document is read before a start", SCENE, () => {
	const scene = heldStartScene(fakeProcesses);
	const startedId = (result: string) => /^started: (\S+)$/m.exec(result)?.[1];

	it.each([
		["a start with no grant to give", "fix it.", { task: TASK, name: "fixer" }],
		["a start that his message granted", "fix it with secret:API_TOKEN.", { task: NAMED }],
	])("names the same team lead after a host restart for %s", async (_what, words, call) => {
		const o = await scene.open();
		const [first] = await o.say(words, call);
		expect(startedId(first!)).toBeDefined();
		await o.reopen();
		const [again] = await o.say("go on.", call);
		expect(startedId(again!)).toBe(startedId(first!));
		expect(processes()).toBe(1);
		expect(await o.grants()).toEqual([]);
	});

	it.each([false, true])("names the team lead of the press for the same call, with a host restart: %s", async (restart) => {
		const o = await scene.open();
		const call = { task: TASK, repo: "https://github.com/acme/site" };
		await o.say("fix the site.", call);
		await o.press((await o.grant()).actionHash, "allow");
		expect(processes()).toBe(1);
		const childId = o.host.teamLeads()[0]?.childId;
		if (restart) await o.reopen();
		const [again] = await o.say("go on.", call);
		expect(startedId(again!)).toBe(childId);
		expect(processes()).toBe(1);
		expect(await o.grants()).toEqual([]);
	});
});
