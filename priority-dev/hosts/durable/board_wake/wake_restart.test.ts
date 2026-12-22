import { spawn } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { testClock, START, wakeRequestIds } from "./wake_host.ts";
import { blocks, expectInputs, openHost, stillInputs, storeFile } from "./wake_scene.ts";

// Slice 14 of priority-dev-board: a host kill loses no wake and shows none twice.

const TIMEOUT = 90_000;
const SCRIPT = join(import.meta.dirname, "killable_wake_host.ts");
// `core` imports its files with no extension. Vitest resolves that and plain Node does not, so the child adds ".ts" itself.
const RESOLVE_TS = `data:text/javascript,import{registerHooks}from"node:module";registerHooks({resolve(s,c,next){try{return next(s,c)}catch(e){if(s.startsWith("."))return next(s+".ts",c);throw e}}})`;

async function killedAt(scenario: "before-send" | "after-send"): Promise<string> {
	const store = storeFile();
	const child = spawn(process.execPath, ["--import", RESOLVE_TS, SCRIPT, store, scenario], { stdio: ["ignore", "pipe", "pipe"], timeout: 60_000 });
	let output = "";
	child.stdout.on("data", (chunk: Buffer) => (output += chunk));
	child.stderr.on("data", (chunk: Buffer) => (output += chunk));
	const signal = await new Promise<NodeJS.Signals | null>((resolve) => child.once("close", (_code, ended) => resolve(ended)));
	expect(signal, output).toBe("SIGKILL");
	return store;
}

describe("a host kill with a wake pending", () => {
	it.each(["before-send", "after-send"] as const)("%s: the restarted host shows the orchestrator exactly one input for the post", { timeout: TIMEOUT }, async (scenario) => {
		const store = await killedAt(scenario);
		const sent = wakeRequestIds(store);
		expect(sent.length, "what the dead host sent").toBe(scenario === "before-send" ? 0 : 1);

		const clock = testClock(START + 60_000);
		const h = await openHost(store, clock);
		clock.advance(5000);
		const [input] = await expectInputs(h, 1, "after the restart");
		const row = (await h.posts())[0]!;
		expect(blocks(input!).map((b) => [b.message, b.text])).toEqual([[row.messageId, "survives the kill"]]);
		clock.advance(60_000);
		await stillInputs(h, 1);
		expect(wakeRequestIds(store)).toEqual([`board:${row.messageId}`]);
	});
});
