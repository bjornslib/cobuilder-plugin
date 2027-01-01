import { type AssistantMessage, createAssistantMessageEventStream, type Provider } from "@earendil-works/pi-ai";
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
 * The OpenRouter upstream providers that no request through Pi may use, from PRIORITY_OPENROUTER_IGNORE (split by commas; empty: none).
 * "Inworld" drops arguments of tool calls of deepseek/deepseek-v4-pro-0813, and the model then repeats the refused call for ever.
 */
export function openRouterIgnore(): string[] {
	return (process.env.PRIORITY_OPENROUTER_IGNORE ?? "Inworld").split(",").map((name) => name.trim()).filter(Boolean);
}

/** A model that OpenRouter serves and pi-ai does not list yet. Its limits are safe guesses, and its cost reads as zero. */
function unlistedOpenrouterModel(base: Provider, id: string) {
	return {
		id,
		name: id,
		api: "openai-completions" as const,
		provider: base.id,
		baseUrl: "https://openrouter.ai/api/v1",
		reasoning: false,
		input: ["text" as const],
		cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
		contextWindow: 128_000,
		maxTokens: 8192,
	};
}

/** The OpenRouter provider of pi-ai for `modelIds`, also one that pi-ai does not list, with that list as the `openRouterRouting` of each model. */
function routedOpenrouterProvider(modelIds: string[]): Provider {
	const base = openrouterProvider();
	const listed = new Set(base.getModels().map((model) => model.id));
	const unlisted = modelIds.filter((id) => !listed.has(id)).map((id) => unlistedOpenrouterModel(base, id));
	const all = [...base.getModels(), ...unlisted];
	const ignore = openRouterIgnore();
	const models = ignore.length === 0 ? all : all.map((model) => ({ ...model, compat: { ...model.compat, openRouterRouting: { ignore } } }));
	return { ...base, getModels: () => models };
}

/**
 * The real models of the host. The provider prefix of each model string picks the pi-ai provider, which reads its key
 * from the environment: nvidia (NVIDIA_API_KEY), openrouter (OPENROUTER_API_KEY), ollama (OLLAMA_API_KEY).
 */
export function realModels(refs: ModelRef[]): Models {
	const models = createModels();
	for (const provider of new Set(refs.map((ref) => ref.provider))) {
		const ids = [...new Set(refs.filter((ref) => ref.provider === provider).map((ref) => ref.modelId))];
		if (provider === "nvidia") models.setProvider(nvidiaProvider());
		else if (provider === "openrouter") models.setProvider(routedOpenrouterProvider(ids));
		else if (provider === "ollama") models.setProvider(ollamaProvider(ids));
		else throw new Error(`no real provider for "${provider}"; pass \`models\` or use nvidia, openrouter, or ollama`);
	}
	return models;
}

const zeroUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };

/** Wrap `models` so `streamSimple` resolves immediately with an aborted message when `options.signal` aborts, even if the underlying stream blocks. */
export function abortableModels(models: Models): Models {
	const streamSimple: Models["streamSimple"] = (model, context, options) => {
		const inner = models.streamSimple(model, context, options);
		const signal = options?.signal;
		if (signal === undefined) return inner;
		const shown = createAssistantMessageEventStream();
		const finishAbort = () => {
			const aborted: AssistantMessage = { role: "assistant", content: [], api: model.api, provider: model.provider, model: model.id, usage: zeroUsage, stopReason: "aborted", errorMessage: "Request was aborted", timestamp: Date.now() };
			shown.push({ type: "error", reason: "aborted", error: aborted });
			shown.end(aborted);
		};
		if (signal.aborted) {
			finishAbort();
			return shown;
		}
		signal.addEventListener("abort", finishAbort, { once: true });
		void (async () => {
			try {
				for await (const event of inner) shown.push(event);
				shown.end(await inner.result());
			} catch (error) {
				const failed: AssistantMessage = { role: "assistant", content: [], api: model.api, provider: model.provider, model: model.id, usage: zeroUsage, stopReason: "error", errorMessage: error instanceof Error ? error.message : String(error), timestamp: Date.now() };
				shown.push({ type: "error", reason: "error", error: failed });
				shown.end(failed);
			} finally {
				signal.removeEventListener("abort", finishAbort);
			}
		})();
		return shown;
	};
	const completeSimple: Models["completeSimple"] = (model, context, options) => streamSimple(model, context, options).result();
	return new Proxy(models, {
		get(target, name) {
			if (name === "streamSimple") return streamSimple;
			if (name === "completeSimple") return completeSimple;
			const member: unknown = Reflect.get(target, name, target);
			return typeof member === "function" ? member.bind(target) : member;
		},
	});
}
