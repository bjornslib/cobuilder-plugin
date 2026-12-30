import { spawn } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { expectSteers, line, raise, reply } from "./blocker_scene.ts";
import { LEADS, startSteerHost } from "./steer_scene.ts";
import { START, testClock, type TestClock } from "./wake_host.ts";
import { storeFile } from "./wake_scene.ts";

// Slice 29 of priority-dev-board: the wake of a blocker raiser across a host restart.

const TIMEOUT = 90_000;
const [A, B] = LEADS;
// `core` imports its files with no extension. Vitest resolves that and plain Node does not, so the child adds ".ts" itself.
const RESOLVE_TS = `data:text/javascript,import{registerHooks}from"node:module";registerHooks({resolve(s,c,next){try{return next(s,c)}catch(e){if(s.startsWith("."))return next(s+".ts",c);throw e}}})`;

async function open(store = storeFile(), clock: TestClock = testClock()) {
	const host = await startSteerHost(store, clock);
	let closed = false;
	const close = async () => {
		if (!closed) await host.close();
		closed = true;
	};
	onTestFinished(close);
	return { ...host, store, clock, close };
}

describe("a blocker thread after a host restart", () => {
	it("still wakes its raiser with a reply", { timeout: TIMEOUT }, async () => {
		const h = await open();
		const thread = await raise(h);
		await h.close();
		const next = await open(h.store, testClock(START + 60_000));
		await reply(next, B, thread, "the answer, later");
		await expectSteers(next, [line(A, thread)]);
	});

	it("steers once for a reply whose task runs again after a kill inside the send", { timeout: TIMEOUT }, async () => {
		const store = storeFile();
		const child = spawn(process.execPath, ["--import", RESOLVE_TS, join(import.meta.dirname, "killable_steer_host.ts"), store, "blocker"], { stdio: ["ignore", "pipe", "pipe"], timeout: 60_000 });
		let output = "";
		child.stdout.on("data", (chunk: Buffer) => (output += chunk));
		child.stderr.on("data", (chunk: Buffer) => (output += chunk));
		const signal = await new Promise<NodeJS.Signals | null>((resolve) => child.once("close", (_code, ended) => resolve(ended)));
		expect(output, "the dead host sent the steer").toContain("STEER ");
		expect(signal, output).toBe("SIGKILL");
		const next = await open(store, testClock(START + 60_000));
		// The reply has its tool result only when the task that the dead host left open has run again.
		await expect.poll(next.answers, { timeout: 10_000 }).toBe(1);
		const thread = (await next.posts()).find((row) => row.text === "survives the kill")!.threadId;
		await expectSteers(next, [line(A, thread)], "after the rerun");
		expect((await next.posts()).filter((row) => row.text === "survives the kill")).toHaveLength(1);
	});
});
