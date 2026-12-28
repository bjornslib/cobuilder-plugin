import { once } from "node:events";
import { createServer } from "node:net";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { type FakeTelegram, loadStartFakeTelegram } from "../test_support/telegram_scenario_modules.ts";

// Slice 31, E11: the fake Telegram Bot API of the scenario runs is a node:http server on 127.0.0.1. It answers the POST routes that the host uses:
// getUpdates long polls for the queued updates from an offset, sendMessage records the message, and any other method answers ok with true.
// These tests run real HTTP against the fake, with no mock of the host.

const TOKEN = "scenario-bot-token";
const started: FakeTelegram[] = [];

afterEach(async () => {
	for (const fake of started.splice(0)) await fake.stop();
});

async function startFake(o?: { userId?: number; chatId?: number; port?: number; firstUpdateId?: number }): Promise<FakeTelegram> {
	const startFakeTelegram = await loadStartFakeTelegram();
	const fake = await startFakeTelegram(o);
	started.push(fake);
	return fake;
}

async function bot(fake: FakeTelegram, method: string, body: object = {}): Promise<{ ok: boolean; result: unknown }> {
	const res = await fetch(`${fake.baseUrl}/bot${TOKEN}/${method}`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	});
	return (await res.json()) as { ok: boolean; result: unknown };
}

describe("the fake Telegram Bot API", () => {
	it("gives a pushed message as an update, with its chat, its sender, and its text", async () => {
		const fake = await startFake();
		fake.push("hello");
		const body = await bot(fake, "getUpdates", { timeout: 0 });
		expect(body.ok).toBe(true);
		expect(body.result).toEqual([
			expect.objectContaining({
				update_id: 1,
				message: expect.objectContaining({
					text: "hello",
					chat: expect.objectContaining({ id: 4242, type: "private" }),
					from: expect.objectContaining({ id: 4242, is_bot: false, username: "scenario_user" }),
				}),
			}),
		]);
	});

	it("gives only the updates from the offset on, so an update that the host has seen is skipped", async () => {
		const fake = await startFake();
		fake.push("first");
		fake.push("second");
		const body = await bot(fake, "getUpdates", { offset: 2, timeout: 0 });
		expect(body.result).toEqual([expect.objectContaining({ update_id: 2, message: expect.objectContaining({ text: "second" }) })]);
	});

	it("records each sendMessage, and answers it with a message id", async () => {
		const fake = await startFake();
		const body = await bot(fake, "sendMessage", { chat_id: 4242, text: "Heard" });
		expect(body.ok).toBe(true);
		expect(body.result).toEqual({ message_id: expect.any(Number) });
		expect(fake.sent()).toEqual([{ chat_id: 4242, text: "Heard" }]);
	});

	it("answers any other method with ok and true", async () => {
		const fake = await startFake();
		expect(await bot(fake, "getMe")).toEqual({ ok: true, result: true });
	});

	it("gives an empty result after a long poll of one second with no update, in 3 seconds or less", async () => {
		const fake = await startFake();
		const began = Date.now();
		const body = await bot(fake, "getUpdates", { timeout: 1 });
		expect(body).toEqual({ ok: true, result: [] });
		expect(Date.now() - began).toBeLessThanOrEqual(3_000);
	});

	it("takes the user and the chat of its updates from its options", async () => {
		const fake = await startFake({ userId: 7, chatId: 8 });
		fake.push("hi");
		const body = await bot(fake, "getUpdates", { timeout: 0 });
		expect(body.result).toEqual([
			expect.objectContaining({ message: expect.objectContaining({ chat: expect.objectContaining({ id: 8 }), from: expect.objectContaining({ id: 7 }) }) }),
		]);
	});

	it("closes its server on stop, so a later call cannot connect", async () => {
		const startFakeTelegram = await loadStartFakeTelegram();
		const fake = await startFakeTelegram();
		await fake.stop();
		await expect(bot(fake, "getUpdates", { timeout: 0 })).rejects.toThrow();
	});

	it("listens on the port of its options, and gives that port in its base URL", async () => {
		const probe = createServer().listen(0, "127.0.0.1");
		await once(probe, "listening");
		const { port } = probe.address() as AddressInfo;
		probe.close();
		await once(probe, "close");
		const fake = await startFake({ port });
		expect(new URL(fake.baseUrl).port).toBe(String(port));
		expect(await bot(fake, "getMe")).toEqual({ ok: true, result: true });
	});

	it("numbers its updates from the first update id of its options, and skips by offset from there", async () => {
		const fake = await startFake({ firstUpdateId: 500 });
		fake.push("first");
		fake.push("second");
		const all = await bot(fake, "getUpdates", { timeout: 0 });
		expect(all.result).toEqual([expect.objectContaining({ update_id: 500 }), expect.objectContaining({ update_id: 501 })]);
		const rest = await bot(fake, "getUpdates", { offset: 501, timeout: 0 });
		expect(rest.result).toEqual([expect.objectContaining({ update_id: 501 })]);
	});
});
