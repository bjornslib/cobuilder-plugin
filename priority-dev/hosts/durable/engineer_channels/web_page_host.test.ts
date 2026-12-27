import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { WebPageState } from "../test_support/web_channel_modules.ts";

// Slice 16, the web page: the runnable entry that the engineer starts. `node web_page_host.ts --store <file> [--port N]` starts the oversight host
// with no team lead (no --team-lead-task, so no ssh and no model call) and the gateway, and prints the page URL with the token fragment once.
// The model key is a placeholder: the orchestrator gets no input here, so nothing reaches the network.

const SCRIPT = join(import.meta.dirname, "web_page_host.ts");
const MODEL_KEY = "model-key-must-never-print-3c9e";
const PAGE_URL = /http:\/\/(?:127\.0\.0\.1|localhost):(\d+)\/#token=([^\s]+)/;

let dir: string;
const children: ChildProcess[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "web-page-host-"));
});

afterEach(async () => {
	for (const child of children.splice(0)) {
		const exited = new Promise((resolve) => child.once("exit", resolve));
		child.kill("SIGKILL");
		await exited;
	}
	await rm(dir, { recursive: true, force: true });
});

type Started = { port: number; token: string; output(): string };

/** Start the entry on a temp store and a free port, and resolve with the URL that it printed. */
async function startEntry(env: Record<string, string>): Promise<Started> {
	expect(existsSync(SCRIPT), "engineer_channels/web_page_host.ts exists").toBe(true);
	const { WEB_PAGE_TOKEN: _drop, ...inherited } = process.env;
	const child = spawn(process.execPath, [SCRIPT, "--store", join(dir, "store.sqlite"), "--port", "0"], {
		env: { ...inherited, OPENROUTER_API_KEY: MODEL_KEY, ...env },
		stdio: ["ignore", "pipe", "pipe"],
	});
	children.push(child);
	let output = "";
	child.stdout?.on("data", (chunk: Buffer) => {
		output += chunk.toString();
	});
	child.stderr?.on("data", (chunk: Buffer) => {
		output += chunk.toString();
	});
	const deadline = Date.now() + 40_000;
	while (!PAGE_URL.test(output) && child.exitCode === null && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 50));
	const found = PAGE_URL.exec(output);
	expect(found, `the entry prints the page URL with the token fragment:\n${output}`).not.toBeNull();
	return { port: Number(found?.[1]), token: decodeURIComponent(found?.[2] ?? ""), output: () => output };
}

describe("web_page_host.ts", () => {
	it("prints the URL of the page once, with the token of WEB_PAGE_TOKEN in the fragment, and serves the page and the state there", async () => {
		const started = await startEntry({ WEB_PAGE_TOKEN: "entry-token-71b0d2" });
		expect(started.token).toBe("entry-token-71b0d2");
		const page = await fetch(`http://127.0.0.1:${started.port}/`);
		expect(page.status).toBe(200);
		expect(await page.text()).not.toContain("entry-token-71b0d2");
		const res = await fetch(`http://127.0.0.1:${started.port}/api/state`, { headers: { authorization: `Bearer ${started.token}` } });
		expect(res.status).toBe(200);
		const state = (await res.json()) as WebPageState;
		expect(state.teamLeads).toEqual([]);
		expect(started.output().match(/#token=/g)).toHaveLength(1);
	}, 60_000);

	it("makes a random token when WEB_PAGE_TOKEN is not set, and the gateway takes it", async () => {
		const started = await startEntry({});
		expect(started.token.length).toBeGreaterThanOrEqual(16);
		const res = await fetch(`http://127.0.0.1:${started.port}/api/state`, { headers: { authorization: `Bearer ${started.token}` } });
		expect(res.status).toBe(200);
		expect((await fetch(`http://127.0.0.1:${started.port}/api/state`)).status).toBe(401);
	}, 60_000);

	it("never prints the model key", async () => {
		const started = await startEntry({ WEB_PAGE_TOKEN: "entry-token-9a4e10" });
		await fetch(`http://127.0.0.1:${started.port}/api/state`, { headers: { authorization: `Bearer ${started.token}` } });
		expect(started.output()).not.toContain(MODEL_KEY);
	}, 60_000);
});
