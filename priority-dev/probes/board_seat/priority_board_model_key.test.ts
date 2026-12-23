import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { EXTENSION_FILE } from "./test_support/pi_lead_modules.ts";

// Slice 25: the extension takes the model keys from the pipe on fd 3. Each case runs in its own node process, so no test touches fd 3 of vitest.
// bash makes the pipe, as the launch script does (a "pipe" of node's spawn is a socket on macOS).

const run = promisify(execFile);

/** Load the extension in the child and report what it did. `again` then puts a file on the free fd 3 and loads a fresh copy of the module. */
const CHILD = `
const fs = require("node:fs");
const inspector = require("node:inspector");
const [url, again] = process.argv.slice(1);
const isOpen = () => { try { fs.fstatSync(3); return true; } catch { return false; } };
const load = async (suffix) => {
  const calls = [];
  const { default: extension } = await import(url + suffix);
  await extension({ events: { on() {} }, registerTool() {}, on() {}, registerProvider: (...args) => calls.push(args) });
  return calls;
};
(async () => {
  const report = { first: await load("") };
  report.openAfterFirst = isOpen();
  report.marker = process.env.PRIORITY_KEY_FD ?? null;
  if (again) {
    report.reusedFd = fs.openSync(again, "r");
    report.second = await load("?again");
    const buffer = Buffer.alloc(100);
    report.left = buffer.toString("utf8", 0, fs.readSync(report.reusedFd, buffer, 0, 100, null));
  }
  if (!again && report.openAfterFirst && process.env.PIPE_TEXT) {
    const buffer = Buffer.alloc(200);
    report.left = buffer.toString("utf8", 0, fs.readSync(3, buffer, 0, 200, null));
  }
  report.listeners = process.listenerCount("SIGUSR1");
  if (report.listeners > 0) {
    process.kill(process.pid, "SIGUSR1");
    await new Promise((done) => setTimeout(done, 300));
    report.inspector = inspector.url() ?? null;
  }
  console.log(JSON.stringify(report));
  process.exit(0);
})();
`;

type Report = { first: unknown[]; openAfterFirst: boolean; marker: string | null; reusedFd?: number; second?: unknown[]; left?: string; listeners: number; inspector?: string | null };

let dir: string;
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "model-key-"));
});
afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

/** `pipe` is the text of the pipe on fd 3. Without it, the child inherits no fd 3. `marker` sets PRIORITY_KEY_FD=3, as the launch script does with the pipe. */
async function child(o: { pipe?: string; again?: string; marker?: boolean } = {}): Promise<Report> {
	const redirect = o.pipe === undefined ? "" : ` 3< <(printf '%s' "$PIPE_TEXT")`;
	const args = [process.execPath, "--inspect-port=0", "-e", CHILD, EXTENSION_FILE.href, ...(o.again === undefined ? [] : [o.again])];
	const { stdout } = await run("bash", ["-c", `exec "$@"${redirect}`, "bash", ...args], { env: { PATH: process.env.PATH ?? "", PIPE_TEXT: o.pipe ?? "", ...(o.marker ? { PRIORITY_KEY_FD: "3" } : {}) }, timeout: 20000 });
	return JSON.parse(stdout.trim().split("\n").at(-1) as string) as Report;
}

const PIPE = "OPENROUTER_API_KEY=or-key=abc123\nNVIDIA_API_KEY=nv-key-456\nOLLAMA_API_KEY=ol-key-789\n";
const REGISTERED = [
	["nvidia", { apiKey: "nv-key-456" }],
	["ollama", { apiKey: "ol-key-789" }],
	["openrouter", { apiKey: "or-key=abc123" }],
];
const byProvider = (calls: unknown[]) => [...(calls as [string, unknown][])].sort((a, b) => a[0].localeCompare(b[0]));

describe("the model key pipe of the priority-board extension", () => {
	it("registers each key of fd 3 with its provider, once, and closes the pipe", async () => {
		const report = await child({ pipe: PIPE, marker: true });
		expect(byProvider(report.first)).toEqual(REGISTERED);
		expect(report.openAfterFirst).toBe(false);
		expect(report.marker).toBeNull();
	});

	it("with no marker, neither reads nor closes fd 3, and registers nothing", async () => {
		const report = await child({ pipe: PIPE });
		expect(report.first).toEqual([]);
		expect(report.openAfterFirst).toBe(true);
		expect(report.left).toBe(PIPE);
		expect(report.listeners).toBeGreaterThan(0);
	});

	it("registers nothing at a second load, and leaves alone what now sits on fd 3", async () => {
		const file = join(dir, "other.txt");
		await writeFile(file, "OPENROUTER_API_KEY=not-a-key-000\n");
		const report = await child({ pipe: PIPE, again: file, marker: true });
		expect(report.openAfterFirst).toBe(false);
		expect(report.marker).toBeNull();
		expect(report.reusedFd).toBe(3);
		expect(report.second).toEqual([]);
		expect(report.left).toBe("OPENROUTER_API_KEY=not-a-key-000\n");
	});

	it("registers nothing and does not throw with no fd 3, and SIGUSR1 opens no debugger", async () => {
		const report = await child();
		expect(report.first).toEqual([]);
		expect(report.listeners).toBeGreaterThan(0);
		expect(report.inspector).toBeNull();
	});

	it("opens no debugger on SIGUSR1 in the lead that read its keys", async () => {
		const report = await child({ pipe: PIPE, marker: true });
		expect(report.listeners).toBeGreaterThan(0);
		expect(report.inspector).toBeNull();
	});
});
