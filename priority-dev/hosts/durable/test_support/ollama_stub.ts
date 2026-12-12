import { DELEGATE_PHRASE, TASK_INTRO, TEAM_LEAD_ANSWER } from "./scripted_model.ts";

/** One chat request that reached the stubbed network. */
export type ChatRequest = {
	url: string;
	authorization: string | null;
	/** The `model` field of the request body. */
	model: string;
	/** The text of the newest message that is not a system note. */
	lastText: string;
	lastRole: string;
};

export type OllamaStub = {
	requests: ChatRequest[];
	restore(): void;
};

type WireMessage = { role: string; content?: unknown };

function wireText(content: unknown): string {
	if (typeof content === "string") return content;
	if (Array.isArray(content)) return content.map((part) => (typeof part?.text === "string" ? part.text : "")).join("");
	return "";
}

function sse(model: string, delta: Record<string, unknown>, finish: string): Response {
	const base = { id: "chatcmpl-stub", object: "chat.completion.chunk", created: 1, model };
	const chunks = [
		{ ...base, choices: [{ index: 0, delta: { role: "assistant", ...delta }, finish_reason: null }] },
		{ ...base, choices: [{ index: 0, delta: {}, finish_reason: finish }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } },
	];
	const body = `${chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("")}data: [DONE]\n\n`;
	return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

function answerFor(request: ChatRequest): Response {
	const { model, lastRole, lastText } = request;
	if (lastRole === "tool") return sse(model, { content: "Delegated." }, "stop");
	if (lastText.startsWith("[Agent result]")) return sse(model, { content: "Report received." }, "stop");
	if (lastText.startsWith(TASK_INTRO)) return sse(model, { content: `Team lead says: ${TEAM_LEAD_ANSWER}` }, "stop");
	if (lastText.includes(DELEGATE_PHRASE)) {
		const args = { action: "spawn", agent_type: "team_lead", label: "Build check", message: "TASK: check the build and report", blocking: false };
		const call = { index: 0, id: "call_stub_1", type: "function", function: { name: "agents", arguments: JSON.stringify(args) } };
		return sse(model, { tool_calls: [call] }, "tool_calls");
	}
	return sse(model, { content: `Heard: ${lastText}` }, "stop");
}

/**
 * Replace `globalThis.fetch` with a stub that records each chat request and answers it like the scripted model does.
 * No request leaves the process. Call `restore()` to put the real fetch back.
 */
export function stubOllamaNetwork(): OllamaStub {
	const original = globalThis.fetch;
	const requests: ChatRequest[] = [];
	globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
		const request = input instanceof Request ? input : undefined;
		const url = request?.url ?? String(input);
		const headers = new Headers(init?.headers ?? request?.headers);
		const raw = init?.body ?? (request === undefined ? undefined : await request.clone().text());
		const body = JSON.parse(typeof raw === "string" ? raw : "{}") as { model?: string; messages?: WireMessage[] };
		const last = [...(body.messages ?? [])].reverse().find((message) => message.role !== "system" && message.role !== "developer");
		const chat: ChatRequest = {
			url,
			authorization: headers.get("authorization"),
			model: body.model ?? "",
			lastText: wireText(last?.content),
			lastRole: last?.role ?? "none",
		};
		requests.push(chat);
		return answerFor(chat);
	}) as typeof fetch;
	return {
		requests,
		restore() {
			globalThis.fetch = original;
		},
	};
}
