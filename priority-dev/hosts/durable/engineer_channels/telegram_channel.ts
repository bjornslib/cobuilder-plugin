import { inertText } from "./inert_text.ts";

/** One update of the Telegram bot, with the fields that the channel reads. */
export type TelegramUpdate = {
	update_id: number;
	message?: { message_id: number; date: number; chat: { id: number; type?: string }; from?: { id: number; is_bot?: boolean; first_name?: string; username?: string }; text?: string; forward_origin?: object; forward_date?: number; via_bot?: object };
	edited_message?: object;
};

/** One message of the engineer from Telegram: the content for the orchestrator, the request id that Durable keeps once, and `typed`: he wrote its text himself. */
export type TelegramMessage = { content: string; requestId: string; typed: boolean };

/** The opening of a Telegram message in the input of the orchestrator. The page shows the text after it. */
export const TELEGRAM_INTRO = "The engineer writes on Telegram";

/**
 * Read one update of the bot. A text message from a sender in `allow` gives the content for the orchestrator and the request id
 * `telegram:<update_id>`, so a repeat of the update keeps its id. An unknown sender, or an update with no text message, gives null. The text of a
 * forwarded message, or of a message that a bot wrote for him, is not his own, so no word of it can grant and it is no input of his.
 */
export function telegramUpdate(u: TelegramUpdate, allow: Set<number>): TelegramMessage | null {
	const message = u.message;
	const sender = message?.from?.id;
	if (sender === undefined || !allow.has(sender)) return null;
	const text = message?.text;
	if (typeof text !== "string" || text.trim() === "") return null;
	const typed = message?.forward_origin === undefined && message?.forward_date === undefined && message?.via_bot === undefined;
	return { content: `${TELEGRAM_INTRO}: ${typed ? text : inertText(text)}`, requestId: `telegram:${u.update_id}`, typed };
}

/** The Telegram API port: `getUpdates` long polls (offset = the newest update id seen + 1, timeout in seconds), and `sendMessage` posts one message. */
export type TelegramApi = {
	getUpdates(o: { offset?: number; timeout: number }): Promise<TelegramUpdate[]>;
	sendMessage(o: { chat_id: number; text: string }): Promise<unknown>;
};

export type TelegramBotApiOptions = { token: string; fetch?: typeof fetch; baseUrl?: string };

const TELEGRAM_API_URL = "https://api.telegram.org";

/** The text of an error and its causes, with the token cut out. */
function reasonOf(error: unknown, token: string): string {
	const parts: string[] = [];
	for (let cause = error, depth = 0; cause !== undefined && cause !== null && depth < 4; cause = (cause as Error).cause, depth++) {
		parts.push(cause instanceof Error ? cause.message : String(cause));
	}
	return parts.join(": ").replaceAll(token, "<bot token>").replaceAll(encodeURIComponent(token), "<bot token>");
}

/**
 * The Telegram API port over the Bot API: each method is a POST to `<baseUrl>/bot<token>/<method>` with a JSON body.
 * A failed call rejects with an error that names the method and never holds the token.
 */
export function telegramBotApi({ token, fetch: fetchFn = fetch, baseUrl = TELEGRAM_API_URL }: TelegramBotApiOptions): TelegramApi {
	async function call<T>(method: string, params: object, waitSeconds = 0): Promise<T> {
		let body: { ok?: boolean; result?: T; description?: string };
		try {
			const response = await fetchFn(`${baseUrl}/bot${token}/${method}`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(params),
				signal: AbortSignal.timeout((waitSeconds + 30) * 1000),
			});
			body = (await response.json()) as typeof body;
		} catch (error) {
			throw new Error(`Telegram ${method} failed: ${reasonOf(error, token)}`);
		}
		if (body.ok !== true) throw new Error(`Telegram ${method} failed: ${reasonOf(body.description ?? "no ok answer", token)}`);
		return body.result as T;
	}
	return {
		getUpdates: ({ offset, timeout }) => call<TelegramUpdate[]>("getUpdates", { offset, timeout, allowed_updates: ["message"] }, timeout),
		sendMessage: ({ chat_id, text }) => call("sendMessage", { chat_id, text }),
	};
}
