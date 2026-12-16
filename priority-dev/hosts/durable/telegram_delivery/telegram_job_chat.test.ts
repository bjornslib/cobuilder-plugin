import { describe, expect, it } from "vitest";
import { type EngineerMessage, type JobChats, loadTelegramChatFor } from "../test_support/telegram_delivery_modules.ts";

// Slice 23, Telegram follows a job: where one message to the engineer goes on Telegram. null means the web page only.

const TELEGRAM_JOB = "team-lead-7";
const WEB_JOB = "team-lead-9";
const JOB_CHAT = 4242;
const USER_CHAT = 5151;

const about = (childId: string | undefined, kind: EngineerMessage["kind"] = "orchestrator-to-engineer"): EngineerMessage => ({ kind, text: "The tests pass.", ...(childId === undefined ? {} : { about: childId }) });
const chats = (users: Record<string, number> = {}): JobChats => ({ jobs: { [TELEGRAM_JOB]: JOB_CHAT }, users });

describe("telegramChatFor without the setting", () => {
	it("sends a message about a job that started on Telegram to the chat of that job", async () => {
		const telegramChatFor = await loadTelegramChatFor();
		expect(telegramChatFor(about(TELEGRAM_JOB), chats(), { allJobs: false })).toBe(JOB_CHAT);
		expect(telegramChatFor(about(TELEGRAM_JOB, "attention"), chats(), { allJobs: false })).toBe(JOB_CHAT);
	});

	it("gives null for a job from the web page, and for a message about no job", async () => {
		const telegramChatFor = await loadTelegramChatFor();
		expect(telegramChatFor(about(WEB_JOB), chats({ bjorn_u: USER_CHAT }), { allJobs: false })).toBeNull();
		expect(telegramChatFor(about(undefined), chats({ bjorn_u: USER_CHAT }), { allJobs: false })).toBeNull();
	});
});

describe("telegramChatFor with --telegram-all-jobs", () => {
	it("sends every message, of any job or of none, to the chat of the username once that chat is known", async () => {
		const telegramChatFor = await loadTelegramChatFor();
		const setting = { allJobs: true as const, username: "bjorn_u" };
		expect(telegramChatFor(about(WEB_JOB), chats({ bjorn_u: USER_CHAT }), setting)).toBe(USER_CHAT);
		expect(telegramChatFor(about(TELEGRAM_JOB), chats({ bjorn_u: USER_CHAT }), setting)).toBe(USER_CHAT);
		expect(telegramChatFor(about(undefined, "attention"), chats({ bjorn_u: USER_CHAT }), setting)).toBe(USER_CHAT);
	});

	it("matches the username in any case", async () => {
		const telegramChatFor = await loadTelegramChatFor();
		expect(telegramChatFor(about(WEB_JOB), chats({ bjorn_u: USER_CHAT }), { allJobs: true, username: "Bjorn_U" })).toBe(USER_CHAT);
	});

	it("never sends to the chat of another user", async () => {
		const telegramChatFor = await loadTelegramChatFor();
		expect(telegramChatFor(about(WEB_JOB), chats({ someone_else: 777 }), { allJobs: true, username: "bjorn_u" })).not.toBe(777);
	});
});
