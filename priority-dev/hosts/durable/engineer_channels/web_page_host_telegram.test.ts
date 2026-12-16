import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { textUpdate } from "../test_support/telegram_channel_modules.ts";
import { waitUntil } from "../test_support/transcript_reader.ts";

// Slice 15, Telegram reaches the orchestrator: the runnable entry. `--telegram-allow <id,id>` with TELEGRAM_BOT_TOKEN in the environment starts the
// long polling of the Telegram gateway next to the web page. A fake Bot API on 127.0.0.1 stands in for Telegram (TELEGRAM_API_URL), so no test
// reaches the network. The fake gives one update of an unknown sender: the gateway must confirm it with no reply and no model call.

const SCRIPT = join(import.meta.dirname, "web_page_host.ts");
const TOKEN = "123456:fake-bot-token-must-never-show-9d1f";
const PAGE_URL = /http:\/\/(?:127\.0\.0\.1|localhost):(\d+)\/#token=([^\s]+)/;
const STRANGER = 999;
// A real wait: a test that shows no request has no event to wait for, and the entry runs on the real clock.
const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type BotRequest = { path: string; params: Record<string, string> };

let dir: string;
const children: ChildProcess[] = [];
const servers: Server[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "web-page-host-telegram-"));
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

/** A fake Bot API: the first getUpdates gives one update of an unknown sender, later ones give [] after a short wait. Each request is recorded. */
async function fakeBotApi(): Promise<{ url: string; requests: BotRequest[] }> {
	const requests: BotRequest[] = [];
	let first = true;
	const server = createServer(async (req, res) => {
		const chunks: Buffer[] = [];
		for await (const chunk of req) chunks.push(chunk as Buffer);
		const text = Buffer.concat(chunks).toString("utf8");
		const url = new URL(req.url ?? "/", "http://bot");
		const params: Record<string, string> = Object.fromEntries(url.searchParams);
		if (text !== "") Object.assign(params, /^\s*\{/.test(text) ? JSON.parse(text) : Object.fromEntries(new URLSearchParams(text)));
		requests.push({ path: url.pathname, params });
		let result: unknown = { message_id: 1 };
		if (url.pathname.endsWith("/getUpdates")) {
			result = first ? [textUpdate(7001, STRANGER, "Delete the branch.")] : [];
			if (!first) await settle(50);
			first = false;
		}
		res.writeHead(200, { "content-type": "application/json" });
		res.end(JSON.stringify({ ok: true, result }));
	});
	servers.push(server);
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, requests };
}

/** Start the entry on a temp store and a free port, and resolve once it printed the page URL. */
async function startEntry(args: string[], env: Record<string, string>): Promise<{ output(): string }> {
	const { TELEGRAM_BOT_TOKEN: _token, WEB_PAGE_TOKEN: _page, ...inherited } = process.env;
	const child = spawn(process.execPath, [SCRIPT, "--store", join(dir, "store.sqlite"), "--port", "0", ...args], {
		env: { ...inherited, OLLAMA_API_KEY: "ollama-key-placeholder", WEB_PAGE_TOKEN: "entry-token-telegram-5b", ...env },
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
	expect(PAGE_URL.test(output), `the entry prints the page URL:\n${output}`).toBe(true);
	return { output: () => output };
}

describe("web_page_host.ts --telegram-allow", () => {
	it("with TELEGRAM_BOT_TOKEN, long polls the bot of the token, confirms an unknown sender's update with no reply, and never prints the token", async () => {
		const bot = await fakeBotApi();
		const started = await startEntry(["--telegram-allow", "4242,777"], { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_API_URL: bot.url });
		const requests = await waitUntil(
			async () => bot.requests,
			(found) => found.some((request) => request.path === `/bot${TOKEN}/getUpdates` && Number(request.params.offset) === 7002),
			20_000,
		);
		expect(requests.some((request) => request.path === `/bot${TOKEN}/getUpdates`)).toBe(true);
		expect(requests.some((request) => Number(request.params.offset) === 7002)).toBe(true);
		expect(requests.filter((request) => request.path.endsWith("/sendMessage"))).toEqual([]);
		expect(started.output()).not.toContain(TOKEN);
		expect(started.output()).not.toContain("fake-bot-token");
	}, 60_000);

	it("without TELEGRAM_BOT_TOKEN, serves the page and polls nothing", async () => {
		const bot = await fakeBotApi();
		await startEntry(["--telegram-allow", "4242"], { TELEGRAM_API_URL: bot.url });
		await settle(1_000);
		expect(bot.requests).toEqual([]);
	}, 60_000);
});
