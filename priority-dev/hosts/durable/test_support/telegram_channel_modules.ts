import { exportOf } from "./host_modules.ts";
import type { WebPageHost } from "./web_channel_modules.ts";

/**
 * The pinned contract of the Telegram channel (slice 15, epic E8).
 *
 * engineer_channels/telegram_channel.ts:
 *   - `telegramUpdate(u, allow)`: an update whose `message.from.id` is in `allow` and whose message has a text that is not blank gives the content
 *     for the orchestrator (it holds the text), the request id `telegram:<update_id>`, and `typed` (false for a forwarded or bot message). An unknown sender, or an update with no text message, gives null.
 *   - `telegramBotApi({ token, fetch?, baseUrl? })`: the Telegram API port over the Bot API (`<baseUrl>/bot<token>/<method>`, default baseUrl
 *     https://api.telegram.org). A failed call rejects with an error whose text, stack, and cause never hold the token.
 */
export type TelegramUpdate = {
	update_id: number;
	message?: { message_id: number; date: number; chat: { id: number; type?: string }; from?: { id: number; is_bot?: boolean; first_name?: string }; text?: string };
	edited_message?: object;
};

export type TelegramUpdateFn = (u: TelegramUpdate, allow: Set<number>) => { content: string; requestId: string; typed: boolean } | null;

export const loadTelegramUpdate = () => exportOf<TelegramUpdateFn>("../engineer_channels/telegram_channel.ts", "telegramUpdate");

/** The Telegram API port: `getUpdates` long polls (offset = the newest update id seen + 1, timeout in seconds), and `sendMessage` posts one message. */
export type TelegramApi = {
	getUpdates(o: { offset?: number; timeout: number }): Promise<TelegramUpdate[]>;
	sendMessage(o: { chat_id: number; text: string }): Promise<unknown>;
};

export type TelegramBotApi = (o: { token: string; fetch?: typeof fetch; baseUrl?: string }) => TelegramApi;

export const loadTelegramBotApi = () => exportOf<TelegramBotApi>("../engineer_channels/telegram_channel.ts", "telegramBotApi");

/**
 * engineer_channels/telegram_gateway.ts: `serveTelegram(options)` long polls `api` until `close`. Each allowed update becomes one host input of the
 * orchestrator (`admitHostInput`, the path of the web gateway) with the request id `telegram:<update_id>`, and the answer of the orchestrator to it goes
 * back with `sendMessage` to the chat of the update. An unknown sender gets no input and no reply. `log` takes each line that the gateway reports.
 */
export type ServeTelegramOptions = { host: WebPageHost; api: TelegramApi; allow: Set<number>; log?: (line: string) => void };

export type TelegramGateway = { close(): Promise<void> };

export type ServeTelegram = (options: ServeTelegramOptions) => Promise<TelegramGateway>;

export const loadServeTelegram = () => exportOf<ServeTelegram>("../engineer_channels/telegram_gateway.ts", "serveTelegram");

/** One text message update from `fromId` in the chat `chatId`. */
export function textUpdate(updateId: number, fromId: number, text: string, chatId: number = fromId): TelegramUpdate {
	return { update_id: updateId, message: { message_id: updateId * 10, date: 1_765_900_000, chat: { id: chatId, type: "private" }, from: { id: fromId, is_bot: false, first_name: "Eng" }, text } };
}

/**
 * A fake Telegram API with no network. `push` queues an update. `getUpdates` drops the updates below its offset (Telegram confirms them),
 * returns the rest, or waits a short time for a push and returns []. Each call and each sent message is recorded.
 */
export function fakeTelegramApi() {
	const polls: { offset?: number; timeout: number }[] = [];
	const sent: { chat_id: number; text: string }[] = [];
	let queue: TelegramUpdate[] = [];
	let wake: (() => void) | undefined;
	const api: TelegramApi = {
		async getUpdates(o) {
			polls.push({ ...o });
			if (o.offset !== undefined) queue = queue.filter((u) => u.update_id >= (o.offset as number));
			if (queue.length === 0) {
				const waited = Promise.withResolvers<void>();
				wake = waited.resolve;
				setTimeout(waited.resolve, 30);
				await waited.promise;
				wake = undefined;
			}
			return [...queue];
		},
		async sendMessage(o) {
			sent.push({ chat_id: o.chat_id, text: o.text });
			return { message_id: sent.length };
		},
	};
	return {
		api,
		polls,
		sent,
		push(u: TelegramUpdate) {
			queue.push(u);
			wake?.();
		},
	};
}
