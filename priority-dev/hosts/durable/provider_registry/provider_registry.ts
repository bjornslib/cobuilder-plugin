import type { Provider } from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";
import { createProvider } from "@earendil-works/pi-ai/models";
import { amazonBedrockProvider } from "@earendil-works/pi-ai/providers/amazon-bedrock";
import { githubCopilotProvider } from "@earendil-works/pi-ai/providers/github-copilot";
import { nvidiaProvider } from "@earendil-works/pi-ai/providers/nvidia";
import { openrouterProvider } from "@earendil-works/pi-ai/providers/openrouter";
import { buildClaudeSdkPiAiProvider, type ClaudeSdkResolvedAuth } from "./claude_sdk_auth.ts";

export type AuthKind =
	| "api_key"
	| "oauth_json"
	| "claude_sdk_token"
	| "aws_bedrock_sso_or_bearer";

export type ProviderId =
	| "openrouter"
	| "nvidia"
	| "ollama"
	| "github-copilot"
	| "anthropic-subscription"
	| "amazon-bedrock";

export type StopReaderSpec = { llmProvider: string; baseUrl: string; keyVar: string };

export type ProviderDefinition = {
	id: ProviderId;
	authKind: AuthKind;
	keyEnvVars: readonly string[];
	redactedEnvVars: readonly string[];
	stopReader?: StopReaderSpec;
	buildPiAiProvider(modelIds: string[], resolved?: unknown): Provider;
};

export type ProviderSpec = ProviderDefinition;

const OLLAMA_BASE_URL = "https://ollama.com/v1";

/**
 * The OpenRouter upstream providers that no request through Pi may use, from PRIORITY_OPENROUTER_IGNORE (split by commas; empty: none).
 * "Inworld" drops arguments of tool calls of deepseek/deepseek-v4-pro-0813, and the model then repeats the refused call for ever.
 */
export function openRouterIgnore(): string[] {
	return (process.env.PRIORITY_OPENROUTER_IGNORE ?? "Inworld").split(",").map((name) => name.trim()).filter(Boolean);
}

/** A model that OpenRouter serves and pi-ai does not list yet. Its limits are safe guesses, and its cost reads as zero. */
function unlistedOpenrouterModel(base: Provider, id: string): ReturnType<Provider["getModels"]>[number] {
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

/** The OpenRouter provider of pi-ai for `modelIds`, including unlisted models, with `openRouterRouting` applied to each model. */
function routedOpenrouterProvider(modelIds: string[]): Provider {
	const base = openrouterProvider();
	const listed = new Set(base.getModels().map((model) => model.id));
	const unlisted = modelIds.filter((id) => !listed.has(id)).map((id) => unlistedOpenrouterModel(base, id));
	const all = [...base.getModels(), ...unlisted];
	const ignore = openRouterIgnore();
	const models = ignore.length === 0 ? all : all.map((model) => ({ ...model, compat: { ...model.compat, openRouterRouting: { ignore } } }));
	return { ...base, getModels: () => models };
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

const PROVIDERS: readonly ProviderDefinition[] = [
	{
		id: "openrouter",
		authKind: "api_key",
		keyEnvVars: ["OPENROUTER_API_KEY"],
		redactedEnvVars: ["OPENROUTER_API_KEY"],
		stopReader: { llmProvider: "openrouter", baseUrl: "https://openrouter.ai/api/v1", keyVar: "OPENROUTER_API_KEY" },
		buildPiAiProvider: (modelIds) => routedOpenrouterProvider(modelIds),
	},
	{
		id: "nvidia",
		authKind: "api_key",
		keyEnvVars: ["NVIDIA_API_KEY"],
		redactedEnvVars: ["NVIDIA_API_KEY"],
		stopReader: { llmProvider: "nvidia_nim", baseUrl: "https://integrate.api.nvidia.com/v1", keyVar: "NVIDIA_API_KEY" },
		buildPiAiProvider: () => nvidiaProvider(),
	},
	{
		id: "ollama",
		authKind: "api_key",
		keyEnvVars: ["OLLAMA_API_KEY"],
		redactedEnvVars: ["OLLAMA_API_KEY"],
		stopReader: { llmProvider: "inception", baseUrl: OLLAMA_BASE_URL, keyVar: "OLLAMA_API_KEY" },
		buildPiAiProvider: (modelIds) => ollamaProvider(modelIds),
	},
	{
		id: "github-copilot",
		authKind: "oauth_json",
		keyEnvVars: ["COPILOT_GITHUB_TOKEN"],
		redactedEnvVars: ["COPILOT_GITHUB_TOKEN"],
		buildPiAiProvider: () => githubCopilotProvider(),
	},
	{
		id: "anthropic-subscription",
		authKind: "claude_sdk_token",
		keyEnvVars: ["CLAUDE_CODE_OAUTH_TOKEN"],
		redactedEnvVars: ["CLAUDE_CODE_OAUTH_TOKEN"],
		buildPiAiProvider: (modelIds, resolved) =>
			buildClaudeSdkPiAiProvider(modelIds, "anthropic-subscription", resolved as ClaudeSdkResolvedAuth | undefined),
	},
	{
		id: "amazon-bedrock",
		authKind: "aws_bedrock_sso_or_bearer",
		keyEnvVars: ["AWS_BEARER_TOKEN_BEDROCK"],
		redactedEnvVars: ["AWS_BEARER_TOKEN_BEDROCK", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"],
		buildPiAiProvider: () => amazonBedrockProvider(),
	},
];

const PROVIDER_MAP = new Map<string, ProviderDefinition>(PROVIDERS.map((provider) => [provider.id, provider]));

/** Returns the provider definition for `id`, or `undefined` if unknown. */
export function getProvider(id: string): ProviderDefinition | undefined {
	if (id === "claude-sdk") {
		const base = PROVIDER_MAP.get("anthropic-subscription")!;
		return {
			...base,
			buildPiAiProvider: (modelIds, resolved) =>
				buildClaudeSdkPiAiProvider(modelIds, "claude-sdk", resolved as ClaudeSdkResolvedAuth | undefined),
		};
	}
	return PROVIDER_MAP.get(id);
}

/** Returns all registered provider definitions. */
export function allProviders(): readonly ProviderDefinition[] {
	return PROVIDERS;
}

/** Returns deduplicated key environment variable names across all registered providers. */
export function allRegistryKeyEnvVars(): string[] {
	return [...new Set(PROVIDERS.flatMap((provider) => provider.keyEnvVars))];
}

/** Returns deduplicated redacted secret environment variable names across all registered providers. */
export function allRedactedKeyEnvVars(): string[] {
	return [...new Set(PROVIDERS.flatMap((provider) => provider.redactedEnvVars))];
}

/** Maps each registry key environment variable name to its owning provider id. */
export function keyVarToProviderMap(): Record<string, ProviderId> {
	const map: Record<string, ProviderId> = {};
	for (const provider of PROVIDERS) {
		for (const keyVar of provider.keyEnvVars) map[keyVar] = provider.id;
	}
	return map;
}
