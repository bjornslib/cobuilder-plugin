import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { describe, expect, it, onTestFinished } from "vitest";
import { TOKEN, TOKEN_NAME } from "../test_support/secret_sharing_modules.ts";
import { type Released, SESSION, stopScene } from "../test_support/stop_first_scene.ts";
import { waitUntil } from "../test_support/transcript_reader.ts";

const TIMEOUT = 60_000;
const MARKER = `[secret:${TOKEN_NAME}]`;
const stopId = (leafId: string) => `stop:${SESSION}:${leafId}`;

async function open(vault = false) {
	const scene = stopScene("scripted", vault);
	const run = await scene.open();
	onTestFinished(run.close);
	return { scene, run };
}
type Run = Awaited<ReturnType<typeof open>>["run"];

/** A stop whose reading hangs, after the turn of the orchestrator on it. */
async function hungStop(run: Run) {
	run.stop("m1", "hang");
	expect(await run.arrived(1)).toEqual([stopId("m1")]);
	await run.idle();
}

/** The inputs of the orchestrator that hold `part`, once there is one. */
const inputsWith = async (run: Run, part: string) => (await waitUntil(run.inputs, (texts) => texts.some((text) => text.includes(part)), 5000)).filter((text) => text.includes(part));

function expectRedacted(text: string) {
	expect(text).toContain(MARKER);
	expect(text).not.toContain(TOKEN);
}

/** The page, the model requests, and the files of the closed store hold no vault value. */
async function expectNoSecretKept(run: Run, storeFile: string) {
	expect(JSON.stringify(await run.page())).not.toContain(TOKEN);
	expect(JSON.stringify(run.model.requests)).not.toContain(TOKEN);
	await run.close();
	for (const name of readdirSync(dirname(storeFile))) expect(readFileSync(join(dirname(storeFile), name), "latin1"), name).not.toContain(TOKEN);
}

describe("a reader that fails after the stop went", { timeout: TIMEOUT }, () => {
	it("shows as not read on the page, and reaches the orchestrator once, with no turn of its own", async () => {
		const { scene, run } = await open();
		await hungStop(run);
		scene.release({ error: "the disk is gone" });
		expect(await run.readState("not read")).toBe("not read");
		expect((await run.lead()).reading).toEqual({ state: "not read", cause: expect.stringContaining("the disk is gone") });
		expect(await inputsWith(run, "the disk is gone")).toHaveLength(1);
		await pause(500);
		expect(run.model.requests, "no turn for the failed reading").toHaveLength(1);
		expect(run.stopIds()).toEqual([stopId("m1")]);
		run.stop("m2", "fail");
		const next = (await run.requests(2))[1]?.all ?? "";
		expect(next.split("the disk is gone")).toHaveLength(2);
	});
});

const LATE: [string, Released, string][] = [
	["a reading", { mark: `digest of ${TOKEN}` }, "digest of"],
	["a failure", { error: `bad key ${TOKEN}` }, "bad key"],
];

describe("the vault values in what the orchestrator gets of a stop", { timeout: TIMEOUT }, () => {
	it("are redacted in the stop input that has no reading", async () => {
		const { scene, run } = await open(true);
		await hungStop(run);
		const inputs = await inputsWith(run, "Last response of m1.");
		expect(inputs).toHaveLength(1);
		expectRedacted(inputs.join("\n"));
		await expectNoSecretKept(run, scene.storeFile);
	});

	it.each(LATE)("are redacted in the record of %s that ends late", async (_name, released, part) => {
		const { scene, run } = await open(true);
		await hungStop(run);
		scene.release(released);
		const records = await inputsWith(run, part);
		expect(records).toHaveLength(1);
		expectRedacted(records.join("\n"));
		await expectNoSecretKept(run, scene.storeFile);
	});

	it("are redacted in the cause of a reading that failed at once, also on the page", async () => {
		const { scene, run } = await open(true);
		run.stop("m1", { error: `bad key ${TOKEN}` });
		await run.readState("not read");
		expectRedacted((await inputsWith(run, "bad key")).join("\n"));
		expect((await run.lead()).reading).toEqual({ state: "not read", cause: expect.stringContaining(`bad key ${MARKER}`) });
		await run.idle();
		await expectNoSecretKept(run, scene.storeFile);
	});
});
