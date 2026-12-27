import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { fakeOpenProcess, opened, resetOpened } from "../../../probes/remote_coding/test_support/fake_open_process.ts";
import { admitHostInput } from "../conversation_host/host_input.ts";
import { ENGINEER_ENTRY } from "../engineer_channels/engineer_input.ts";
import { awakeHosts, HOUR, sceneFolder, testClock } from "../test_support/keep_awake_scene.ts";

// Slice 37 of priority-dev-board: the flags of the runnable host. The store holds one open attention item, or one message of the engineer,
// of a chosen age. A host start alone writes no beat. The host runs the start check before it prints the page URL.

const SCRIPT = join(import.meta.dirname, "..", "engineer_channels", "web_page_host.ts");
const TIMEOUT = 60_000;
const awakeHost = awakeHosts({ open: fakeOpenProcess, opened, reset: resetOpened });

/** A store whose one attention item opened `age` ms ago. */
async function storeWithWait(age: number): Promise<string> {
	const dir = await sceneFolder();
	const clock = testClock();
	clock.advance(-age);
	const run = await awakeHost({ dir, clock });
	await run.openItem();
	await run.close();
	return dir;
}

/** A store whose last work is a message of the engineer `age` ms ago. */
async function storeWithWork(age: number): Promise<string> {
	const dir = await sceneFolder();
	const clock = testClock();
	clock.advance(-age);
	const run = await awakeHost({ dir, clock });
	const awake = await run.keepAwake();
	await admitHostInput(run.host.harness, run.host.orchestratorId, "Web answer: go on", "answer-1", ENGINEER_ENTRY);
	await run.idle();
	await awake.tick();
	await run.close();
	return dir;
}

/** Run the entry until it prints the page URL or ends, then kill it. */
async function runEntry(dir: string, args: string[]): Promise<{ code: number | null; output: string }> {
	const child = spawn(process.execPath, [SCRIPT, "--store", join(dir, "store.sqlite"), "--port", "0", ...args], { env: { ...process.env, OPENROUTER_API_KEY: "placeholder-key" }, stdio: ["ignore", "pipe", "pipe"] });
	const done = Promise.withResolvers<number | null>();
	let output = "";
	const onData = (chunk: Buffer) => {
		output += chunk.toString();
		if (output.includes("#token=")) done.resolve(null);
	};
	child.stdout?.on("data", onData);
	child.stderr?.on("data", onData);
	const exited = new Promise<void>((resolve) =>
		child.once("exit", (code) => {
			done.resolve(code);
			resolve();
		}),
	);
	onTestFinished(async () => {
		child.kill("SIGKILL");
		await exited;
	});
	const code = await done.promise;
	return { code, output };
}

describe("web_page_host.ts --beat", { timeout: TIMEOUT }, () => {
	it.each([
		["writes it for a wait of 7 hours, under the default of 480 minutes", 7 * HOUR, [], true],
		["writes none for a wait of 9 hours", 9 * HOUR, [], false],
		["writes none for a wait of 1 hour with --awake-while-waiting-minutes 30", HOUR, ["--awake-while-waiting-minutes", "30"], false],
		["writes it for a wait of 9 hours with --awake-while-waiting-minutes 600", 9 * HOUR, ["--awake-while-waiting-minutes", "600"], true],
	])("%s", async (_name, age, args, written) => {
		const dir = await storeWithWait(age);
		const beat = join(dir, "entry-beat");
		const { output } = await runEntry(dir, ["--beat", beat, "--awake-after-work-minutes", "0", ...args]);
		expect(output, "the host must print the page URL").toContain("#token=");
		expect(existsSync(beat)).toBe(written);
	});

	it("writes none at the start of a host with no work and no wait", async () => {
		const dir = await sceneFolder();
		const beat = join(dir, "entry-beat");
		const { output } = await runEntry(dir, ["--beat", beat]);
		expect(output).toContain("#token=");
		expect(existsSync(beat)).toBe(false);
	});

	it.each([
		["writes it for work of 1 hour ago, under the default of 120 minutes", HOUR, [], true],
		["writes none for work of 3 hours ago", 3 * HOUR, [], false],
		["writes it for work of 3 hours ago with --awake-after-work-minutes 240", 3 * HOUR, ["--awake-after-work-minutes", "240"], true],
	])("%s", async (_name, age, args, written) => {
		const dir = await storeWithWork(age);
		const beat = join(dir, "entry-beat");
		const { output } = await runEntry(dir, ["--beat", beat, ...args]);
		expect(output, "the host must print the page URL").toContain("#token=");
		expect(existsSync(beat)).toBe(written);
	});

	it.each(["--awake-after-work-minutes", "--awake-while-waiting-minutes"])("refuses a value of %s that is not a number of minutes", async (flag) => {
		const dir = await sceneFolder();
		const { code, output } = await runEntry(dir, ["--beat", join(dir, "beat"), flag, "soon"]);
		expect(code).toBe(1);
		expect(output).toContain(flag);
		expect(output).not.toMatch(/unknown option/i);
	});
});
