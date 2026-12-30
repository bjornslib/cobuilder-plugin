import { setTimeout as pause } from "node:timers/promises";
import { describe, expect, it, onTestFinished } from "vitest";
import { CHILD, type Read, stopScene } from "../test_support/stop_first_scene.ts";

// openrig-borrowings slice 33: the orchestrator hears once of a reading that a host restart cut off.

const TIMEOUT = 60_000;

type Scene = ReturnType<typeof stopScene>;

async function open(scene: Scene) {
	const run = await scene.open();
	onTestFinished(() => run.close());
	return run;
}

/** What the orchestrator has of a restart, after time for a late or a second message. */
async function toldOfRestart(run: Awaited<ReturnType<typeof open>>) {
	await pause(500);
	await run.idle();
	return (await run.inputs()).filter((text) => /restart/i.test(text));
}

/** A first host run with one stop for each read, which ends while a hanging one still runs. */
async function firstRun(scene: Scene, reads: Read[]) {
	const run = await open(scene);
	for (const [at, read] of reads.entries()) {
		run.stop(`m${at + 1}`, read);
		await run.arrived(at + 1);
		if (read !== "hang") await run.readState(read === "fail" ? "not read" : "read");
	}
	await run.idle();
	await run.close();
}

const CUT: [string, Read[]][] = [
	["the newest stop", ["hang"]],
	["an older stop, though a newer one was read", ["hang", { mark: "two" }]],
];

describe("a reading that a host restart cut off", { timeout: TIMEOUT }, () => {
	it.each(CUT)("reaches the orchestrator once, also after a second restart, when it is that of %s", async (_name, reads) => {
		const scene = stopScene();
		await firstRun(scene, reads);

		const second = await open(scene);
		const told = await toldOfRestart(second);
		expect(told, (await second.inputs()).join("\n---\n")).toHaveLength(1);
		expect(told[0]).toContain(CHILD);
		expect(told[0]).toContain("m1");
		// The report is a record: it starts no turn.
		expect(second.model.requests).toEqual([]);
		await second.close();

		const third = await open(scene);
		expect(await toldOfRestart(third)).toEqual(told);
	});

	it.each([
		["ended", { mark: "one" }],
		["failed", "fail"],
	] as [string, Read][])("is not reported for a reading that %s before the restart", async (_name, read) => {
		const scene = stopScene();
		await firstRun(scene, [read]);
		expect(await toldOfRestart(await open(scene))).toEqual([]);
	});
});
