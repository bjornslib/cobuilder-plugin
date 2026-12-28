// The fake Telegram Bot API of a telegram scenario: a node:http server on 127.0.0.1 that answers the POST routes the host uses. getUpdates long polls
// for the queued updates from an offset, sendMessage records the message, and any other method answers ok with true. A scenario pushes the goal and
// the engineer's messages as updates, and reads what the host sent back.

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

/** The user that a scenario run speaks as, and the chat of its updates. A start without options gives these. */
export const SCENARIO_USER = { id: 4242, username: "scenario_user" } as const;

export type FakeTelegram = {
	baseUrl: string;
	push(text: string): void;
	sent(): { chat_id: number; text: string }[];
	stop(): Promise<void>;
};

type Update = { update_id: number; message: { message_id: number; date: number; chat: { id: number; type: "private" }; from: { id: number; is_bot: false; username: string }; text: string } };
type Params = { offset?: number; timeout?: number; chat_id?: number; text?: string };

const MAX_POLL_S = 2;
const POLL_MS = 50;

async function readBody(req: IncomingMessage): Promise<string> {
	const chunks: Buffer[] = [];
	for await (const chunk of req) chunks.push(chunk as Buffer);
	return Buffer.concat(chunks).toString();
}

/**
 * Start the fake. `userId` and `chatId` give the sender and the chat of each pushed message, and default to SCENARIO_USER. `port` is the port it listens
 * on, default a free one. `firstUpdateId` is the id of the first pushed update, default 1: a host drops an update id that its store already holds.
 */
export async function startFakeTelegram(o: { userId?: number; chatId?: number; port?: number; firstUpdateId?: number } = {}): Promise<FakeTelegram> {
	const userId = o.userId ?? SCENARIO_USER.id;
	const chatId = o.chatId ?? SCENARIO_USER.id;
	const updates: Update[] = [];
	const sentMessages: { chat_id: number; text: string }[] = [];
	let messageIds = 0;
	let closed = false;

	async function pollUpdates(offset: number, seconds: number): Promise<Update[]> {
		const deadline = Date.now() + seconds * 1000;
		for (;;) {
			const fresh = updates.filter((update) => update.update_id >= offset);
			if (fresh.length > 0 || closed || Date.now() >= deadline) return fresh;
			const tick = Promise.withResolvers<void>();
			setTimeout(tick.resolve, POLL_MS);
			await tick.promise;
		}
	}

	async function methodResult(method: string, params: Params): Promise<unknown> {
		if (method === "getUpdates") return pollUpdates(params.offset ?? 0, Math.min(params.timeout ?? 0, MAX_POLL_S));
		if (method !== "sendMessage") return true;
		sentMessages.push({ chat_id: params.chat_id ?? chatId, text: params.text ?? "" });
		messageIds += 1;
		return { message_id: messageIds };
	}

	async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
		const match = /^\/bot[^/]+\/([A-Za-z]+)$/.exec(req.url ?? "");
		const text = await readBody(req);
		const params = (text === "" ? {} : JSON.parse(text)) as Params;
		const result = match === null ? undefined : await methodResult(match[1] ?? "", params);
		res.writeHead(match === null ? 404 : 200, { "content-type": "application/json" });
		res.end(JSON.stringify(match === null ? { ok: false, description: "not found" } : { ok: true, result }));
	}

	const server = createServer((req, res) => {
		route(req, res).catch(() => {
			res.writeHead(400, { "content-type": "application/json" });
			res.end(JSON.stringify({ ok: false, description: "bad request" }));
		});
	});
	const listening = Promise.withResolvers<void>();
	server.once("error", listening.reject);
	server.listen(o.port ?? 0, "127.0.0.1", listening.resolve);
	await listening.promise;
	const { port } = server.address() as AddressInfo;

	return {
		baseUrl: `http://127.0.0.1:${port}`,
		push(text) {
			const id = (o.firstUpdateId ?? 1) + updates.length;
			const message = { message_id: id, date: Math.floor(Date.now() / 1000), chat: { id: chatId, type: "private" as const }, from: { id: userId, is_bot: false as const, username: SCENARIO_USER.username }, text };
			updates.push({ update_id: id, message });
		},
		sent: () => sentMessages.map((message) => ({ ...message })),
		async stop() {
			closed = true;
			server.closeAllConnections();
			const done = Promise.withResolvers<void>();
			server.close(() => done.resolve());
			await done.promise;
		},
	};
}
