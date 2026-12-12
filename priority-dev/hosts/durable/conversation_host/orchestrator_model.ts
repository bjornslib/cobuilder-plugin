import type { Provider } from "@earendil-works/pi-ai";
import { createModels, createProvider, type Models } from "@earendil-works/pi-ai/models";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";
import { nvidiaProvider } from "@earendil-works/pi-ai/providers/nvidia";
import { openrouterProvider } from "@earendil-works/pi-ai/providers/openrouter";

/** A model string split in its two parts: `provider/modelId`, where the model id may hold more slashes. */
export type ModelRef = { provider: string; modelId: string };

const OLLAMA_BASE_URL = "https://ollama.com/v1";

export function modelRef(model: string): ModelRef {
	const split = model.indexOf("/");
	if (split <= 0 || split === model.length - 1) throw new Error(`model must be "provider/modelId", got "${model}"`);
	return { provider: model.slice(0, split), modelId: model.slice(split + 1) };
}

/** Ollama Cloud speaks the OpenAI chat API. pi-ai 1.8.0 has no provider for it, so the host builds one for the ids that it needs. */
function ollamaProvider(modelIds: string[]): Provider<"openai-completions"> {
	return createProvider({
		id: "ollama",
		name: "Ollama Cloud",
		baseUrl: OLLAMA_BASE_URL,
		auth: {
			apiKey: {
				name: "Ollama API key",
				resolve: async ({ ctx, credential, signal }) => {
					signal.throwIfAborted();
					if (credential?.key) return { auth: { apiKey: credential.key }, env: credential.env, source: "stored credential" };
					const value = await ctx.env("OLLAMA_API_KEY");
					return value ? { auth: { apiKey: value }, source: "OLLAMA_API_KEY" } : undefined;
				},
			},
		},
		api: openAICompletionsApi(),
		models: modelIds.map((id) => ({
			id,
			name: id,
			api: "openai-completions" as const,
			provider: "ollama",
			baseUrl: OLLAMA_BASE_URL,
			reasoning: false,
			input: ["text" as const],
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
			contextWindow: 128_000,
			maxTokens: 8192,
		})),
	});
}

/**
 * The real models of the host. The provider prefix of each model string picks the pi-ai provider, which reads its key
 * from the environment: nvidia (NVIDIA_API_KEY), openrouter (OPENROUTER_API_KEY), ollama (OLLAMA_API_KEY).
 */
export function realModels(refs: ModelRef[]): Models {
	const models = createModels();
	for (const provider of new Set(refs.map((ref) => ref.provider))) {
		if (provider === "nvidia") models.setProvider(nvidiaProvider());
		else if (provider === "openrouter") models.setProvider(openrouterProvider());
		else if (provider === "ollama") models.setProvider(ollamaProvider([...new Set(refs.filter((ref) => ref.provider === "ollama").map((ref) => ref.modelId))]));
		else throw new Error(`no real provider for "${provider}"; pass \`models\` or use nvidia, openrouter, or ollama`);
	}
	return models;
}
