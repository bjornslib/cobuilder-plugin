import { afterEach, describe, expect, it, vi } from "vitest";
import { modelRef, realModels } from "../conversation_host/orchestrator_model.ts";

// OpenRouter adds models faster than pi-ai lists them. The host still has to run one that the engineer names.

const ANSWER = `data: {"id":"1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n`;

describe("an OpenRouter model that pi-ai does not list", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.unstubAllGlobals();
	});

	it("sends the orchestrator's request with its id and the ignored upstreams", async () => {
		vi.stubEnv("OPENROUTER_API_KEY", "placeholder-key");
		vi.stubEnv("PRIORITY_OPENROUTER_IGNORE", "Inworld");
		const bodies: { model?: string; provider?: unknown }[] = [];
		vi.stubGlobal("fetch", async (_url: unknown, init: { body: string }) => {
			bodies.push(JSON.parse(init.body));
			return new Response(ANSWER, { headers: { "content-type": "text/event-stream" } });
		});
		const ref = modelRef("openrouter/mistralai/mistral-5-flash");
		const models = realModels([ref]);
		const model = models.getModel(ref.provider, ref.modelId);
		if (model === undefined) throw new Error("The host has no model for the id");
		await models.completeSimple(model, { messages: [{ role: "user", content: "hi", timestamp: 0 }] });
		expect(bodies[0]).toMatchObject({ model: "mistralai/mistral-5-flash", provider: { ignore: ["Inworld"] } });
	});
});
