import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BROKEN_JSON, CORE_POLICY_FILE, editByHand, policyWithReply } from "../test_support/policy_source_modules.ts";

// policy-deciders slice 1, the policy file is the control. `node web_page_host.ts --store <file> [--policy <file>]` decides by the policy file:
// with no --policy, the file is `<store file>.policy.json`. A missing file gets a copy of the core policy file once, and the core file keeps its bytes.
// `GET /api/state` shows `answerSwitch`: on, off, custom, or error, read from the file at each request. The host runs with no team lead,
// so no model call and no ssh happen. The model key is a placeholder.

const SCRIPT = join(import.meta.dirname, "web_page_host.ts");
const PAGE_URL = /http:\/\/(?:127\.0\.0\.1|localhost):(\d+)\/#token=([^\s]+)/;
const TOKEN = "policy-token-5e21c8";
const sha = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");
const CORE_SHA = sha(CORE_POLICY_FILE);

let dir: string;
let storeFile: string;
const children: ChildProcess[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "web-page-host-policy-"));
	storeFile = join(dir, "store.sqlite");
});

afterEach(async () => {
	for (const child of children.splice(0)) {
		if (child.exitCode !== null || child.signalCode !== null) continue;
		const exited = new Promise((resolve) => child.once("exit", resolve));
		child.kill("SIGKILL");
		await exited;
	}
	await rm(dir, { recursive: true, force: true });
	expect(sha(CORE_POLICY_FILE), "the core policy file keeps its bytes").toBe(CORE_SHA);
});

/** Start the entry on the temp store and a free port, with `--policy <policy>` when it is given, and resolve with the port it printed. */
async function startEntry(policy?: string): Promise<{ port: number; output(): string }> {
	const { WEB_PAGE_TOKEN: _drop, ...inherited } = process.env;
	const args = [SCRIPT, "--store", storeFile, "--port", "0", ...(policy === undefined ? [] : ["--policy", policy])];
	const child = spawn(process.execPath, args, { env: { ...inherited, OLLAMA_API_KEY: "ollama-key-placeholder", WEB_PAGE_TOKEN: TOKEN }, stdio: ["ignore", "pipe", "pipe"] });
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
	expect(found, `the entry prints the page URL:\n${output}`).not.toBeNull();
	return { port: Number(found?.[1]), output: () => output };
}

async function answerSwitchOf(port: number): Promise<unknown> {
	const res = await fetch(`http://127.0.0.1:${port}/api/state`, { headers: { authorization: `Bearer ${TOKEN}` } });
	expect(res.status).toBe(200);
	return ((await res.json()) as { answerSwitch?: unknown }).answerSwitch;
}

describe("web_page_host.ts --policy", () => {
	it("copies the core policy file to a missing --policy path, with the same bytes", async () => {
		const policy = join(dir, "team.policy.json");
		await startEntry(policy);
		expect(existsSync(policy)).toBe(true);
		expect(sha(policy)).toBe(CORE_SHA);
	}, 60_000);

	it("with no --policy, copies the core policy file to <store file>.policy.json", async () => {
		await startEntry();
		const policy = `${storeFile}.policy.json`;
		expect(existsSync(policy)).toBe(true);
		expect(sha(policy)).toBe(CORE_SHA);
	}, 60_000);

	it("keeps a --policy file that exists, byte for byte", async () => {
		const policy = join(dir, "team.policy.json");
		editByHand(policy, policyWithReply("ASK"));
		const before = sha(policy);
		const { port } = await startEntry(policy);
		await answerSwitchOf(port);
		expect(sha(policy)).toBe(before);
	}, 60_000);
});

describe("GET /api/state answerSwitch", () => {
	it.each([
		["ALLOW", "on"],
		["ASK", "off"],
		["DENY", "custom"],
		["absent", "custom"],
	])("with orchestrator-reply %s in the file, it is %s", async (verdict, state) => {
		const policy = join(dir, "team.policy.json");
		editByHand(policy, policyWithReply(verdict));
		const { port } = await startEntry(policy);
		expect(await answerSwitchOf(port)).toBe(state);
	}, 60_000);

	it("is error for a file that does not load, and the host still serves the page", async () => {
		const policy = join(dir, "team.policy.json");
		editByHand(policy, BROKEN_JSON);
		const { port } = await startEntry(policy);
		expect(await answerSwitchOf(port)).toBe("error");
		expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(200);
	}, 60_000);

	it("follows a hand edit of the file with no restart", async () => {
		const policy = join(dir, "team.policy.json");
		const { port } = await startEntry(policy);
		expect(await answerSwitchOf(port)).toBe("on");
		editByHand(policy, policyWithReply("ASK"));
		expect(await answerSwitchOf(port)).toBe("off");
		editByHand(policy, BROKEN_JSON);
		expect(await answerSwitchOf(port)).toBe("error");
		editByHand(policy, policyWithReply("ALLOW"));
		expect(await answerSwitchOf(port)).toBe("on");
	}, 60_000);
});
