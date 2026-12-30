import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openSandboxFixture, SECRET_B } from "../test_support/sandbox_launch_fixture.ts";
import { waitUntil } from "../test_support/transcript_reader.ts";

// Slice 24: `--report-at HH:MM` sends the day report to the allowed Telegram chat once a day, also across a restart. A fake Bot API on
// 127.0.0.1 stands in for Telegram. The time 00:00 is always past, so the first tick of a new store sends at once.

const SCRIPT = join(import.meta.dirname, "web_page_host.ts");
const TOKEN = "123456:fake-report-bot-token-4c1e";
const PAGE_URL = /http:\/\/(?:127\.0\.0\.1|localhost):(\d+)\/#token=([^\s]+)/;
const CHAT = "4242";
// A real wait: a test that shows no request has no event to wait for, and the entry runs on the real clock.
const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type BotRequest = { path: string; params: Record<string, string> };

let dir: string;
const children: ChildProcess[] = [];
const servers: Server[] = [];

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "web-page-host-report-"));
});

afterEach(async () => {
	for (const child of children.splice(0)) await kill(child);
	for (const server of servers.splice(0)) {
		server.closeAllConnections();
		await new Promise((resolve) => server.close(resolve));
	}
	await rm(dir, { recursive: true, force: true });
});

async function kill(child: ChildProcess): Promise<void> {
	if (child.exitCode !== null || child.signalCode !== null) return;
	const exited = new Promise((resolve) => child.once("exit", resolve));
	child.kill("SIGKILL");
	await exited;
}

/** A fake Bot API that gives `updates` once, then none. Each request is recorded. */
async function fakeBotApi(updates: object[] = []): Promise<{ url: string; sends(): BotRequest[]; offsets(): string[] }> {
	const requests: BotRequest[] = [];
	const pending = [...updates];
	const server = createServer(async (req, res) => {
		const chunks: Buffer[] = [];
		for await (const chunk of req) chunks.push(chunk as Buffer);
		const text = Buffer.concat(chunks).toString("utf8");
		const url = new URL(req.url ?? "/", "http://bot");
		const params: Record<string, string> = Object.fromEntries(url.searchParams);
		if (text !== "") Object.assign(params, /^\s*\{/.test(text) ? JSON.parse(text) : Object.fromEntries(new URLSearchParams(text)));
		requests.push({ path: url.pathname, params });
		if (url.pathname.endsWith("/getUpdates")) await settle(50);
		res.writeHead(200, { "content-type": "application/json" });
		res.end(JSON.stringify({ ok: true, result: url.pathname.endsWith("/getUpdates") ? pending.splice(0) : { message_id: 1 } }));
	});
	servers.push(server);
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const sends = () => requests.filter((request) => request.path.endsWith("/sendMessage"));
	const offsets = () => requests.filter((request) => request.path.endsWith("/getUpdates")).map((request) => String(request.params.offset));
	return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, sends, offsets };
}

/** Start the entry on the store of the test. Resolves once it printed the page URL or ended. */
async function startEntry(args: string[], env: Record<string, string>) {
	const { TELEGRAM_BOT_TOKEN: _token, WEB_PAGE_TOKEN: _page, ...inherited } = process.env;
	const child = spawn(process.execPath, [SCRIPT, "--store", join(dir, "store.sqlite"), "--port", "0", ...args], {
		env: { ...inherited, OLLAMA_API_KEY: "ollama-key-placeholder", WEB_PAGE_TOKEN: "entry-token-report-7a", ...env },
		stdio: ["ignore", "pipe", "pipe"],
	});
	children.push(child);
	let output = "";
	for (const stream of [child.stdout, child.stderr])
		stream?.on("data", (chunk: Buffer) => {
			output += chunk.toString();
		});
	let closed = false;
	child.once("close", () => {
		closed = true;
	});
	const deadline = Date.now() + 40_000;
	while (!PAGE_URL.test(output) && !closed && Date.now() < deadline) await settle(50);
	return { child, output: () => output, served: PAGE_URL.test(output), closed: () => closed };
}

const REPORT = ["--report-at", "00:00", "--telegram-allow", CHAT];

describe("web_page_host.ts --report-at", () => {
	it("sends one day report to the allowed chat, and none again after a restart", async () => {
		const bot = await fakeBotApi();
		const env = { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_API_URL: bot.url };
		const first = await startEntry(REPORT, env);
		expect(first.served, first.output()).toBe(true);
		await waitUntil(
			async () => bot.sends(),
			(found) => found.length > 0,
			20_000,
		);
		await settle(500);
		expect(bot.sends()).toHaveLength(1);
		expect(String(bot.sends()[0]?.params.chat_id)).toBe(CHAT);
		expect(bot.sends()[0]?.params.text).toContain("Day report, ");
		await kill(first.child);

		const second = await startEntry(REPORT, env);
		expect(second.served, second.output()).toBe(true);
		await settle(1_000);
		expect(bot.sends()).toHaveLength(1);
		expect(first.output() + second.output()).not.toContain("fake-report-bot-token");
	}, 90_000);

	it("sends the day report to the chat of the --telegram-all-jobs user alone", async () => {
		const from = { id: 5353, is_bot: false, username: "Boss_user" };
		const hello = { update_id: 100, message: { message_id: 1, date: Math.floor(Date.now() / 1000), chat: { id: 5353, type: "private" }, from, text: "hello" } };
		const bot = await fakeBotApi([hello]);
		const env = { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_API_URL: bot.url };
		const args = ["--telegram-allow", `${CHAT},5353`, "--telegram-all-jobs", "boss_user"];
		const first = await startEntry(args, env);
		expect(first.served, first.output()).toBe(true);
		// The next offset says that the host took the update, so it knows the chat of the user.
		await waitUntil(
			async () => bot.offsets(),
			(offsets) => offsets.includes("101"),
			20_000,
		);
		await kill(first.child);

		const second = await startEntry([...args, "--report-at", "00:00"], env);
		expect(second.served, second.output()).toBe(true);
		const reports = () => bot.sends().filter((send) => send.params.text?.includes("Day report, "));
		await waitUntil(
			async () => reports(),
			(found) => found.length > 0,
			20_000,
		);
		await settle(500);
		expect(reports().map((send) => String(send.params.chat_id))).toEqual(["5353"]);
	}, 90_000);

	it("sends the day report with a vault value redacted", async () => {
		const machine = await openSandboxFixture();
		try {
			await writeFile(machine.piPath, '#!/bin/sh\nwhile read -r line; do :; done\n');
			const bot = await fakeBotApi();
			const env = {
				TELEGRAM_BOT_TOKEN: TOKEN,
				TELEGRAM_API_URL: bot.url,
				PATH: `${join(machine.dir, "bin")}:${process.env.PATH}`,
				HOME: machine.home,
				OPENROUTER_API_KEY: "openrouter-key-placeholder",
			};
			const args = ["--team-leads", "local", "--sandbox", "--jobs-root", join(machine.dir, "jobs"), "--vault-dir", machine.vaultDir, "--env-file", machine.envFile, "--pi-path", machine.piPath, "--agent-template", machine.template, "--nvm-dir", machine.nvmDir];
			const first = await startEntry([...args, "--team-lead-task", `Fix the ${SECRET_B} queue`], env);
			expect(first.served, first.output()).toBe(true);
			await waitUntil(
				async () => first.output(),
				(output) => output.includes("team lead started:"),
				30_000,
			);
			await kill(first.child);

			const second = await startEntry([...args, ...REPORT], env);
			expect(second.served, second.output()).toBe(true);
			await waitUntil(
				async () => bot.sends(),
				(found) => found.length > 0,
				20_000,
			);
			const text = bot.sends().map((send) => send.params.text).join("\n");
			expect(text).toContain("[secret:SECRET_B]");
			expect(text).not.toContain(SECRET_B);
		} finally {
			for (const child of children.splice(0)) await kill(child);
			await machine.close();
		}
	}, 120_000);

	it("sends nothing without TELEGRAM_BOT_TOKEN", async () => {
		const bot = await fakeBotApi();
		const started = await startEntry(REPORT, { TELEGRAM_API_URL: bot.url });
		expect(started.served, started.output()).toBe(true);
		await settle(1_000);
		expect(bot.sends()).toEqual([]);
	}, 60_000);

	it.each([
		["a time that is no time of a day", ["--report-at", "25:00", "--telegram-allow", CHAT]],
		["no allowed Telegram chat", ["--report-at", "07:00"]],
	])("ends with an error that names --report-at for %s", async (_case, args) => {
		const bot = await fakeBotApi();
		const started = await startEntry(args, { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_API_URL: bot.url });
		const ended = await waitUntil(
			async () => started.closed(),
			(done) => done,
			20_000,
		);
		expect(ended).toBe(true);
		expect(started.child.exitCode).not.toBe(0);
		expect(started.output()).toContain("--report-at");
		expect(started.output()).not.toContain("Unknown option");
	}, 60_000);
});
