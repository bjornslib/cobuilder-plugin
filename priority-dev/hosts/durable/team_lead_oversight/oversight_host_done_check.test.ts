import { describe, expect, it, vi } from "vitest";
import { goalRowScene, hostRows } from "../test_support/goal_row_scene.ts";

// openrig-borrowings slice 27: a job whose goal holds a `Check:` line shows met only after the host ran that command. The real host, web page,
// and Telegram gateway run offline; the route answers for the two sandboxes.

const GOAL = "Goal: Make the reader keep its marks.\nCheck: npm test -- marks";

/** The `doneCheck` row of one stop input, parsed, or undefined when the block has none. */
const checkOf = (input: string) => {
	const row = hostRows(input).find((line) => line.startsWith("doneCheck: "));
	return row === undefined ? undefined : (JSON.parse(row.slice("doneCheck: ".length).replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&")) as { state: string; changed: string[] });
};

describe("the done check of a job", () => {
	it("runs only on a stop that reads done, and puts its result in the block of that stop", async () => {
		const scene = await goalRowScene();
		const lead = (await scene.say(GOAL, "Fix the reader"))!;

		expect(checkOf(await scene.stop(lead))).toEqual({ state: "not run yet", changed: [] });
		expect(scene.checks.calls).toEqual([]);

		scene.checks.changed = ["test/marks.test.ts"];
		expect(checkOf(await scene.stop(lead, { status: "done" }))).toEqual({ state: "met", changed: ["test/marks.test.ts"] });
		expect(scene.checks.calls).toEqual([{ childId: lead, command: "npm test -- marks" }]);
		expect((await scene.teamLeads()).map((each) => each.check)).toEqual([{ state: "met", changed: ["test/marks.test.ts"] }]);
	});

	it("does not carry a result to a later stop that did not run the check", async () => {
		const scene = await goalRowScene();
		const lead = (await scene.say(GOAL, "Fix the reader"))!;
		await scene.stop(lead, { status: "done" });
		expect(checkOf(await scene.stop(lead))).toEqual({ state: "not run yet", changed: [] });
	});

	it("reads not met when the command fails, and when the host cannot run it", async () => {
		const logged = vi.spyOn(console, "error").mockImplementation(() => {});
		const scene = await goalRowScene();
		const lead = (await scene.say(GOAL, "Fix the reader"))!;
		scene.checks.state = "not met";
		expect(checkOf(await scene.stop(lead, { status: "done" }))).toEqual({ state: "not met", changed: [] });
		scene.checks.fails = true;
		expect(checkOf(await scene.stop(lead, { status: "done" }))).toEqual({ state: "not met", changed: [] });
		logged.mockRestore();
	});

	it("keeps the check and its result through a restart", async () => {
		const scene = await goalRowScene();
		const lead = (await scene.say(GOAL, "Fix the reader"))!;
		await scene.stop(lead, { status: "done" });
		await scene.restart();
		await vi.waitFor(async () => expect((await scene.teamLeads()).map((each) => each.check)).toEqual([{ state: "met", changed: [] }]));
	});

	it("gives a job without a Check: line no check row and runs nothing", async () => {
		const scene = await goalRowScene();
		const lead = (await scene.say("Goal: Tidy the reader.", "Fix the reader"))!;
		expect(checkOf(await scene.stop(lead, { status: "done" }))).toBeUndefined();
		expect(scene.checks.calls).toEqual([]);
		expect((await scene.teamLeads()).map((each) => each.check)).toEqual([undefined]);
	});

	it("starts nothing for a turn whose message holds two Check: lines", async () => {
		const scene = await goalRowScene();
		await scene.say(`${GOAL}\nCheck: npm run lint`, "Fix the reader").catch(() => {});
		expect(scene.started).toEqual([]);
		expect((await scene.toolResults()).join("\n")).toContain("Check:");
	});
});
