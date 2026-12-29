import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { loadWaitingWorkReport } from "../test_support/host_modules.ts";
import { ROLE_LINE, steerTextOf } from "../test_support/steer_message.ts";
import { waitUntil } from "../test_support/transcript_reader.ts";
import { delivered, type KillAt, type OnceOptions, startOnceHost, storeOf, TEXT } from "./once_host.ts";

// openrig-borrowings slice 2: one steer is one post in the lead thread and one message to the lead, also over a host kill. The lead
// is in its first run, so no stop and no reading names its session.

const TIMEOUT = 90_000;
const RESOLVE_TS = `data:text/javascript,import{registerHooks}from"node:module";registerHooks({resolve(s,c,next){try{return next(s,c)}catch(e){if(s.startsWith("."))return next(s+".ts",c);throw e}}})`;

/** A store folder whose host died by SIGKILL at `killAt`. */
async function killedAt(killAt: KillAt, state: "stopped" | "running"): Promise<string> {
	const dir = mkdtempSync(join(tmpdir(), "steer-once-"));
	const child = spawn(process.execPath, ["--import", RESOLVE_TS, join(import.meta.dirname, "killable_once_host.ts"), dir, killAt, state], { stdio: ["ignore", "pipe", "pipe"], timeout: 60_000 });
	let output = "";
	child.stdout.on("data", (chunk: Buffer) => (output += chunk));
	child.stderr.on("data", (chunk: Buffer) => (output += chunk));
	const signal = await new Promise<NodeJS.Signals | null>((resolve) => child.once("close", (_code, ended) => resolve(ended)));
	expect(signal, output).toBe("SIGKILL");
	return dir;
}

/** The next host, when the call that the dead host left open has its result. */
async function nextHost(dir: string, options: OnceOptions = {}) {
	const host = await startOnceHost(dir, options);
	onTestFinished(() => host.close());
	expect(await waitUntil(host.answered, Boolean, 10_000), "the open call has run again").toBe(true);
	const results = await host.results();
	expect(results).toHaveLength(1);
	return { ...host, result: results.join("") };
}

describe("a host kill inside one steer", () => {
	it.each([
		["after the post, before the start of a stopped lead", "restart", "stopped"],
		["after the start of a stopped lead, before the send", "steer", "stopped"],
		["after the post, before the send to a running lead", "steer", "running"],
		["after the send to a running lead", "sent", "running"],
		["after the send to a lead that it started", "sent", "stopped"],
	] as const)("%s: one post and one message", { timeout: TIMEOUT }, async (_name, killAt, state) => {
		const dir = await killedAt(killAt, state);
		const next = await nextHost(dir);
		expect(next.result).toMatch(/Steer outcome: (sent|duplicate)/);
		expect(delivered(dir).map((message) => message.text)).toEqual([expect.stringMatching(ROLE_LINE)]);
		expect(delivered(dir).map((message) => steerTextOf(message.text))).toEqual([TEXT]);
		expect(await next.postsWith(TEXT)).toHaveLength(1);
		expect((await loadWaitingWorkReport())(storeOf(dir)).pendingSteers).toEqual([]);
	});

	it("sends nothing when the next host cannot read the session file, and says why", { timeout: TIMEOUT }, async () => {
		const dir = await killedAt("steer", "running");
		const next = await nextHost(dir, { unreadable: true });
		expect(next.result).toContain("Input/output error");
		expect(delivered(dir)).toEqual([]);
	});
});
