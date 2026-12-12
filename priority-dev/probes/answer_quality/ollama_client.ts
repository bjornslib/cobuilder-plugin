// The model client of the answer-quality run: one prompt to Ollama Cloud, the reply text back.
// The key comes from OLLAMA_API_KEY in the process environment. Nothing here writes it, prints it, or puts it in an error.
// An error holds the HTTP status only: never a request or response body, because both can hold private transcript text.

/** The model client contract that scoreOrchestrator takes as its fourth argument: one prompt in, the reply text out. */
export type ModelClient = { complete(model: string, prompt: string): Promise<string> };

const ENDPOINT = "https://ollama.com/v1/chat/completions";
/** Per-call timeout. A reasoning model can think for a while before it answers. */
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

/** The Ollama Cloud client. `model` may carry the `ollama/` prefix, which the endpoint does not take. */
export function modelClient(): ModelClient {
	const key = process.env.OLLAMA_API_KEY;
	if (key === undefined || key === "") throw new Error("OLLAMA_API_KEY is not set");
	return {
		async complete(model, prompt) {
			const body = JSON.stringify({ model: model.replace(/^ollama\//, ""), messages: [{ role: "user", content: prompt }], stream: false });
			let status: number | null = null;
			for (let attempt = 1; attempt <= TRIES; attempt += 1) {
				const result = await post(key, body);
				status = result.status;
				const content = result.reply?.choices?.[0]?.message?.content;
				if (typeof content === "string" && content.trim() !== "") return content;
				if (result.reply !== null) throw new Error("ollama: reply with no text");
				// Retry once on a network error, a timeout, a 429, or a 5xx. Another status ends the loop.
				if (status !== null && status !== 429 && status < 500) break;
			}
			throw new Error(`ollama: no reply (${status === null ? "network error or timeout" : `HTTP ${status}`})`);
		},
	};
}
