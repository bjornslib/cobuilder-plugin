import { spawnSync } from "node:child_process";
import { setTimeout as pause } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it, onTestFinished } from "vitest";
import { leadThreadEntries } from "../conversation_view/lead_thread_entries.ts";
import { CHILD, lastResponseOf, stopScene } from "../test_support/stop_first_scene.ts";

// openrig-borrowings slice 33: a stop that was delivered just before a host kill gets its thread entry at the next start, once.

const TIMEOUT = 90_000;
const HOST = fileURLToPath(new URL("./killable_stop_host.ts", import.meta.url));
const RESOLVE_TS = `data:text/javascript,import{registerHooks}from"node:module";registerHooks({resolve(s,c,next){try{return next(s,c)}catch(error){if(s.startsWith(".")&&!s.endsWith(".ts"))return next(s+".ts",c);throw error}}})`;

async function open(storeFile: string) {
	const run = await stopScene("scripted", false, storeFile).open();
	onTestFinished(() => run.close());
	return run;
}

async function threadOf(run: Awaited<ReturnType<typeof open>>) {
	const read = async () => (await leadThreadEntries(run.host)).get(CHILD) ?? [];
	for (let i = 0; i < 200 && (await read()).length === 0; i++) await pause(25);
	// Time for a second entry.
	await pause(500);
	return read();
}

describe("a stop that was delivered just before a host kill", () => {
	it("is in the lead thread once after the next start, and still once after a second restart", { timeout: TIMEOUT }, async () => {
		const scene = stopScene();
		await (await scene.open()).close();
		const killed = spawnSync(process.execPath, ["--import", RESOLVE_TS, HOST, scene.storeFile], { encoding: "utf8", timeout: 60_000 });
		expect(killed.stdout, killed.stderr).toContain("ADMITTED");
		expect(killed.signal).toBe("SIGKILL");

		for (const start of ["first", "second"]) {
			const run = await open(scene.storeFile);
			const thread = await threadOf(run);
			expect(thread.map((entry) => [entry.kind, entry.text]), `after the ${start} start`).toEqual([["stop", lastResponseOf("m1")]]);
			expect(await run.inputs().then((inputs) => inputs.filter((text) => text.includes(lastResponseOf("m1"))))).toHaveLength(1);
			await run.close();
		}
	});
});
