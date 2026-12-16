import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { waitUntil } from "../test_support/transcript_reader.ts";

// Slice 23, Telegram follows a job: the runnable entry takes `--telegram-all-jobs <username>` beside `--telegram-allow`. A fake Bot API on
// 127.0.0.1 stands in for Telegram (TELEGRAM_API_URL), and it gives no update, so no model call and no network call happens.

const SCRIPT = join(import.meta.dirname, "web_page_host.ts");
const TOKEN = "123456:fake-bot-token-must-never-show-9d1f";
const PAGE_URL = /http:\/\/(?:127\.0\.0\.1|localhost):(\d+)\/#token=([^\s]+)/;
// A real wait: the entry is a child process on the real clock.
const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let dir: string;
const children: ChildProcess[] = [];
const servers: Server[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "web-page-host-all-jobs-"));
});

afterEach(async () => {
	for (const child of children.splice(0)) {
		if (child.exitCode !== null || child.signalCode !== null) continue;
		const exited = new Promise((resolve) => child.once("exit", resolve));
		child.kill("SIGKILL");
		await exited;
	}
	for (const server of servers.splice(0)) {
		server.closeAllConnections();
		await new Promise((resolve) => server.close(resolve));
	}
	await rm(dir, { recursive: true, force: true });
});

/** A fake Bot API: each getUpdates gives [] after a short wait. Each request path is recorded. */
async function fakeBotApi(): Promise<{ url: string; paths: string[] }> {
	const paths: string[] = [];
	const server = createServer(async (req, res) => {
		for await (const _chunk of req);
		paths.push(new URL(req.url ?? "/", "http://bot").pathname);
		if (req.url?.endsWith("/getUpdates")) await settle(50);
		res.writeHead(200, { "content-type": "application/json" });
		res.end(JSON.stringify({ ok: true, result: req.url?.endsWith("/getUpdates") ? [] : { message_id: 1 } }));
	});
	servers.push(server);
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, paths };
}

/** Start the entry on a temp store and a free port, and give its output once it printed the page URL or ended. */
async function startEntry(args: string[], env: Record<string, string>): Promise<string> {
	const { TELEGRAM_BOT_TOKEN: _token, WEB_PAGE_TOKEN: _page, ...inherited } = process.env;
	const child = spawn(process.execPath, [SCRIPT, "--store", join(dir, "store.sqlite"), "--port", "0", ...args], {
		env: { ...inherited, OLLAMA_API_KEY: "ollama-key-placeholder", WEB_PAGE_TOKEN: "entry-token-all-jobs-3c", ...env },
		stdio: ["ignore", "pipe", "pipe"],
	});
	children.push(child);
	let closed = false;
	child.once("close", () => {
		closed = true;
	});
	let output = "";
	child.stdout?.on("data", (chunk: Buffer) => {
		output += chunk.toString();
	});
	child.stderr?.on("data", (chunk: Buffer) => {
		output += chunk.toString();
	});
	const deadline = Date.now() + 40_000;
	while (!PAGE_URL.test(output) && !closed && Date.now() < deadline) await settle(50);
	return output;
}

describe("web_page_host.ts --telegram-all-jobs", () => {
	it("takes a username beside --telegram-allow, serves the page, long polls the bot, and never prints the token", async () => {
		const bot = await fakeBotApi();
		const output = await startEntry(["--telegram-allow", "4242", "--telegram-all-jobs", "bjorn_u"], { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_API_URL: bot.url });
		expect(PAGE_URL.test(output), `the entry prints the page URL:\n${output}`).toBe(true);
		const paths = await waitUntil(
			async () => bot.paths,
			(found) => found.includes(`/bot${TOKEN}/getUpdates`),
			20_000,
		);
		expect(paths).toContain(`/bot${TOKEN}/getUpdates`);
		expect(paths.filter((path) => path.endsWith("/sendMessage"))).toEqual([]);
		expect(output).not.toContain("fake-bot-token");
	}, 60_000);
});
