// The model client of the answer-quality runs on OpenRouter, for ANSWER_QUALITY_CLIENT_MODULE: one prompt in, the reply text back.
// It stands in for ollama_client.ts when Ollama Cloud is over its limit. The model ids are the OpenRouter ids, with an optional `openrouter/` prefix.
// The key comes from OPENROUTER_API_KEY. An error holds the HTTP status only, never a request or response body.
import type { ModelClient } from "./ollama_client.ts";

const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
const TIMEOUT_MS = 240_000;
const TRIES = 2;

type ChatReply = { choices?: { message?: { content?: unknown } }[] };

async function post(key: string, body: string): Promise<{ status: number | null; reply: ChatReply | null }> {
	try {
		const response = await fetch(ENDPOINT, {
			method: "POST",
			headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
			body,
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		if (!response.ok) return { status: response.status, reply: null };
		return { status: response.status, reply: (await response.json()) as ChatReply };
	} catch {
		return { status: null, reply: null };
	}
}

export function modelClient(): ModelClient {
	const key = process.env.OPENROUTER_API_KEY;
	if (key === undefined || key === "") throw new Error("OPENROUTER_API_KEY is not set");
	return {
		async complete(model, prompt) {
			const body = JSON.stringify({ model: model.replace(/^openrouter\//, ""), messages: [{ role: "user", content: prompt }] });
			let status: number | null = null;
			for (let attempt = 1; attempt <= TRIES; attempt += 1) {
				const result = await post(key, body);
				status = result.status;
				const content = result.reply?.choices?.[0]?.message?.content;
				if (typeof content === "string" && content.trim() !== "") return content;
				if (result.reply !== null) throw new Error("openrouter: reply with no text");
				if (status !== null && status !== 429 && status < 500) break;
			}
			throw new Error(`openrouter: no reply (${status === null ? "network error or timeout" : `HTTP ${status}`})`);
		},
	};
}
