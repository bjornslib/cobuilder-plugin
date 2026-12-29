import { describe, expect, it } from "vitest";
import { GITHUB, heldStartScene, launchNames, MAP, processes, settle, VALUES, written } from "../test_support/held_start_scene.ts";
import { expectSoon } from "../test_support/telegram_delivery_modules.ts";

// Slice 7: the press of the engineer on a grant item, on the page (`POST /api/item`). Allow starts that team lead once with exactly the names on
// the item. Deny starts nothing. A failed start goes back to held.

const SCENE = { timeout: 40_000 };
const TASK = "Fix the failing test.";
const NAMED = `${TASK} secret:API_TOKEN`;
const onItem = (item: { grant: { secrets: { name: string }[] } }) => item.grant.secrets.map((secret) => secret.name).filter((name) => name !== GITHUB).sort();

describe("Allow on a grant item", SCENE, () => {
	const scene = heldStartScene();

	it("starts that team lead once with exactly the names on the item, closes the item, and tells the orchestrator", async () => {
		const o = await scene.open();
		await o.say("fix it with secret:API_TOKEN.", { task: `${TASK} secret:DB_PASSWORD` });
		const item = await o.grant();
		expect(onItem(item)).toEqual(["API_TOKEN", "DB_PASSWORD"]);
		const before = (await o.userInputs()).length;

		expect(["error", "unknown", "denied"]).not.toContain(await o.press(item.actionHash, "allow"));
		expect(processes()).toBe(1);
		expect(launchNames(0)).toEqual(["API_TOKEN", "DB_PASSWORD"]);
		expect(written(0)).toContain(TASK);
		expect(o.host.teamLeads()).toHaveLength(1);
		expect(await o.grants()).toEqual([]);
		expect(await o.startDocuments()).toBe(1);
		const inputs = await expectSoon(o.userInputs, (all) => all.length > before, "the orchestrator heard of the press");
		const told = inputs.slice(before);
		expect(told).toHaveLength(1);
		expect(told[0]).toContain(`#${item.number}`);
		expect(told[0]).toContain(o.host.teamLeads()[0]!.childId);
	});

	it("clones the mapped repo and gives the token and the mapped secrets of the item, and no more after a changed file", async () => {
		const o = await scene.open();
		await o.say("fix the site.", { task: TASK, repo: "acme/site" });
		const item = await o.grant();
		await o.writeConfig(MAP.replace("DB_PASSWORD]", "DB_PASSWORD, EXTRA_KEY]"));
		await o.press(item.actionHash, "allow");
		expect(processes()).toBe(1);
		expect(o.cloned()).toEqual(["https://github.com/acme/site.git"]);
		expect(launchNames(0)).toEqual(["API_TOKEN", "DB_PASSWORD", GITHUB].sort());
		expect(written(0)).toContain(TASK);
		const line = written(0).split("\n").filter((row) => row.includes("API_TOKEN"));
		expect(line, "the host line names the variables").toHaveLength(1);
		expect(line[0]).toContain("DB_PASSWORD");
		for (const value of Object.values(VALUES)) expect(written(0)).not.toContain(value);
	});

	it("starts one team lead for two presses at once, and nothing for a later press", async () => {
		const o = await scene.open();
		await o.say("fix it.", { task: NAMED });
		const { actionHash } = await o.grant();
		await Promise.all([o.press(actionHash, "allow"), o.press(actionHash, "allow")]);
		expect(await o.press(actionHash, "allow")).toBe("unknown");
		await settle();
		expect(o.route.calls).toBe(1);
		expect(processes()).toBe(1);
	});

	it("starts only the team lead of the pressed item", async () => {
		const o = await scene.open();
		await o.say("fix it.", { task: `First. ${NAMED}` }, { task: "Second. secret:DB_PASSWORD" });
		const items = await o.grants();
		expect(items).toHaveLength(2);
		const second = items.find((item) => item.grant.task.includes("Second."))!;
		await o.press(second.actionHash, "allow");
		expect(processes()).toBe(1);
		expect(launchNames(0)).toEqual(["DB_PASSWORD"]);
		expect(written(0)).toContain("Second.");
		expect((await o.grants()).map((item) => item.grant.task)).toEqual([expect.stringContaining("First.")]);
	});
});

describe("Deny on a grant item", SCENE, () => {
	const scene = heldStartScene();

	it("starts nothing, closes the item, and a later Allow does nothing, also after a host restart", async () => {
		const o = await scene.open();
		await o.say("fix it.", { task: NAMED });
		const item = await o.grant();
		expect(await o.press(item.actionHash, "deny")).toBe("denied");
		expect(await o.grants()).toEqual([]);
		expect(await o.press(item.actionHash, "allow")).toBe("unknown");
		await o.reopen();
		expect(await o.press(item.actionHash, "allow")).toBe("unknown");
		await settle();
		expect(o.route.calls).toBe(0);
		expect(processes()).toBe(0);
		expect(await o.startDocuments()).toBe(0);
	});

	it("opens no second item for a repeat, and a message that names the secret then starts it", async () => {
		const o = await scene.open();
		await o.say("fix it.", { task: NAMED });
		await o.press((await o.grant()).actionHash, "deny");
		const [repeat] = await o.say("go on.", { task: NAMED });
		expect(repeat).toContain("started: none");
		expect(await o.grants()).toEqual([]);
		const [named] = await o.say("use secret:API_TOKEN.", { task: NAMED });
		expect(named).toContain("started: team-lead-");
		expect(launchNames(0)).toEqual(["API_TOKEN"]);
	});
});

describe("a start that fails after Allow", SCENE, () => {
	const scene = heldStartScene();

	it("leaves no process and no start document, keeps the item with the reason, and starts only at a new press", async () => {
		const o = await scene.open();
		await o.say("fix it.", { task: NAMED });
		const item = await o.grant();
		o.route.reason = `fake: the studio is full ${VALUES.DB_PASSWORD}`;

		expect(await o.press(item.actionHash, "allow")).toBe("error");
		const held = await o.grant();
		expect(held.actionHash).toBe(item.actionHash);
		expect(held.reason).toContain("the studio is full");
		expect(held.reason).not.toContain(VALUES.DB_PASSWORD);
		expect(processes()).toBe(0);
		expect(o.host.teamLeads()).toEqual([]);
		expect(await o.startDocuments()).toBe(0);
		await settle();
		expect(o.route.calls, "no retry without a press").toBe(1);

		o.route.reason = undefined;
		await o.press(item.actionHash, "allow");
		expect(processes()).toBe(1);
		expect(launchNames(0)).toEqual(["API_TOKEN"]);
		expect(await o.grants()).toEqual([]);
		expect(await o.startDocuments()).toBe(1);
	});

	it("is still held after a host restart, so the restart tells nobody and a press starts it", async () => {
		const o = await scene.open();
		await o.say("fix it.", { task: NAMED });
		const item = await o.grant();
		o.route.reason = "fake: the studio is full";
		await o.press(item.actionHash, "allow");
		o.route.reason = undefined;
		const before = (await o.userInputs()).length;
		await o.reopen();
		await settle();
		expect((await o.userInputs()).length).toBe(before);
		await o.press((await o.grant()).actionHash, "allow");
		expect(processes()).toBe(1);
	});
});
