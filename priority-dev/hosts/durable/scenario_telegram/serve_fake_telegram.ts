// The Telegram stand-in of a live run: the fake Bot API as a process. Each line of stdin is a message from the user, and each message that the host sends
// is printed. Start it in tmux, and give the host TELEGRAM_API_URL=http://127.0.0.1:<port>.
//
//   node serve_fake_telegram.ts [--port <port>] [--user-id <id>]

import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { SCENARIO_USER, startFakeTelegram } from "./fake_telegram.ts";

const DEFAULT_PORT = "62700";
const PRINT_MS = 500;

const { values } = parseArgs({ options: { port: { type: "string" }, "user-id": { type: "string" } } });
const userId = Number(values["user-id"] ?? SCENARIO_USER.id);
// The update ids start at the time in seconds, so a host does not drop them as repeats of an earlier stand-in run.
const fake = await startFakeTelegram({ userId, chatId: userId, port: Number(values.port ?? DEFAULT_PORT), firstUpdateId: Math.floor(Date.now() / 1000) });
console.log(`fake Telegram on ${fake.baseUrl}`);

createInterface({ input: process.stdin }).on("line", (line) => fake.push(line));

let printed = 0;
setInterval(() => {
	const sent = fake.sent();
	for (const message of sent.slice(printed)) console.log(`sent ${message.chat_id}: ${message.text}`);
	printed = sent.length;
}, PRINT_MS);
