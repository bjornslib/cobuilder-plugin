// Loaded with `node --import` before web_page_host.ts: no request leaves the machine. Each chat request to OpenRouter goes to the file
// OPENROUTER_STUB_LOG as one JSON line. A request whose newest message is of the engineer gets the call `start_team_lead` with
// OPENROUTER_STUB_CALL as its arguments, and each other request gets the text "Noted".
import { appendFileSync } from "node:fs";

const network = globalThis.fetch;

function reply(model: string, delta: object, finish: string): Response {
	const chunk = (choice: object) => `data: ${JSON.stringify({ id: "stub", object: "chat.completion.chunk", created: 0, model, choices: [{ index: 0, ...choice }] })}\n\n`;
	const body = `${chunk({ delta: { role: "assistant", ...delta } })}${chunk({ delta: {}, finish_reason: finish })}data: [DONE]\n\n`;
	return new Response(body, { headers: { "content-type": "text/event-stream" } });
}

globalThis.fetch = async (input, init) => {
	const request = new Request(input, init);
	const { hostname } = new URL(request.url);
	if (hostname === "127.0.0.1" || hostname === "localhost") return network(request);
	if (hostname !== "openrouter.ai") throw new Error(`the stub lets no request leave the machine: ${hostname}`);
	const { model, messages } = (await request.json()) as { model: string; messages: { role: string }[] };
	appendFileSync(process.env.OPENROUTER_STUB_LOG as string, `${JSON.stringify({ model, messages })}\n`);
	if (messages.at(-1)?.role !== "user") return reply(model, { content: "Noted" }, "stop");
	const call = { index: 0, id: "call-1", type: "function", function: { name: "start_team_lead", arguments: process.env.OPENROUTER_STUB_CALL } };
	return reply(model, { tool_calls: [call] }, "tool_calls");
};
