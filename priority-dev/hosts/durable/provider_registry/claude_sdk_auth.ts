import { accessSync, constants, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { type AssistantMessage, createAssistantMessageEventStream, type Model, type Provider, type ProviderStreams } from "@earendil-works/pi-ai";
import { createProvider } from "@earendil-works/pi-ai/models";
import { anthropicProvider } from "@earendil-works/pi-ai/providers/anthropic";

export const CLAUDE_SDK_STRIPPED_ENV_VARS = [
	"ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_USE_VERTEX", "CLAUDE_CODE_USE_FOUNDRY",
] as const;

const STRIPPED_SET = new Set<string>(CLAUDE_SDK_STRIPPED_ENV_VARS);
const ZERO_USAGE = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };

export type ClaudeSdkLaunchMounts = { roExecutablePath: string; rwClaudeConfigDir: string };
export type Fd3ClaudeSdkCredential = { kind: "claude_sdk_token"; provider: "anthropic-subscription"; oauthToken: string; claudeConfigDir: string; executablePath: string };
type DynamicSdkProvider = { streamSimple?: (model: unknown, context: unknown, options?: unknown) => AsyncIterable<unknown> & { result(): Promise<AssistantMessage> } };
export type ClaudeSdkProviderCtor = new (cfg: { childEnv?: Record<string, string | undefined>; pathToClaudeCodeExecutable?: string }) => DynamicSdkProvider;
export type ClaudeSdkResolvedAuth = { oauthToken?: string; claudeConfigDir?: string; executablePath?: string; ClaudeSdkProvider?: ClaudeSdkProviderCtor };

function readClaudeSdkConfig(configPath: string): Record<string, unknown> {
	let raw: string;
	try {
		raw = readFileSync(configPath, "utf8");
	} catch (error) {
		throw new Error(`Failed to read claude-sdk.json at ${configPath}: ${String(error)}`);
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch (error) {
		throw new Error(`Invalid JSON in claude-sdk.json at ${configPath}: ${String(error)}`);
	}
	if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
		throw new Error(`claude-sdk.json at ${configPath} must be a JSON object`);
	}
	return parsed as Record<string, unknown>;
}

function assertExecutableExists(execPath: string): void {
	let stats: ReturnType<typeof statSync>;
	try {
		stats = statSync(execPath);
	} catch (error) {
		throw new Error(`Claude executable does not exist at ${execPath}: ${String(error)}`);
	}
	if (!stats.isFile()) throw new Error(`Claude executable path is not a file: ${execPath}`);
	try {
		accessSync(execPath, constants.X_OK);
	} catch (error) {
		throw new Error(`Claude executable at ${execPath} is not executable: ${String(error)}`);
	}
}

/** Resolves claude-sdk.json executable path, validates it on disk, and returns bwrap mounts plus optional fd-3 payload. */
export function resolveClaudeSdkLaunch(o: { claudeSdkConfigPath: string; jobDir: string; oauthToken: string }): { mounts: ClaudeSdkLaunchMounts; fd3Entry: Fd3ClaudeSdkCredential };
export function resolveClaudeSdkLaunch(o: { claudeSdkConfigPath: string; jobDir: string; oauthToken?: string }): { mounts: ClaudeSdkLaunchMounts; fd3Entry?: Fd3ClaudeSdkCredential };
export function resolveClaudeSdkLaunch(o: { claudeSdkConfigPath: string; jobDir: string; oauthToken?: string }): { mounts: ClaudeSdkLaunchMounts; fd3Entry?: Fd3ClaudeSdkCredential } {
	if ("oauthToken" in o && (typeof o.oauthToken !== "string" || o.oauthToken.trim() === "")) {
		throw new Error("CLAUDE_CODE_OAUTH_TOKEN must be non-empty");
	}
	const rawExec = readClaudeSdkConfig(o.claudeSdkConfigPath).pathToClaudeCodeExecutable;
	if (typeof rawExec !== "string" || rawExec.trim() === "") {
		throw new Error(`claude-sdk.json at ${o.claudeSdkConfigPath} must define pathToClaudeCodeExecutable`);
	}
	const execPath = rawExec.trim();
	assertExecutableExists(execPath);
	const rwClaudeConfigDir = join(o.jobDir, "claude-config");
	const mounts: ClaudeSdkLaunchMounts = { roExecutablePath: execPath, rwClaudeConfigDir };
	if (o.oauthToken === undefined) return { mounts };
	return { mounts, fd3Entry: { kind: "claude_sdk_token", provider: "anthropic-subscription", oauthToken: o.oauthToken, claudeConfigDir: rwClaudeConfigDir, executablePath: execPath } };
}

/** Builds an isolated child environment for ClaudeSdkProvider without mutating baseEnv or process.env. */
export function buildClaudeSdkChildEnv(
	baseEnv: Record<string, string | undefined>,
	o: { oauthToken: string; claudeConfigDir?: string },
): Record<string, string | undefined> {
	if (typeof o.oauthToken !== "string" || o.oauthToken.trim() === "") {
		throw new Error("CLAUDE_CODE_OAUTH_TOKEN must be non-empty");
	}
	if (o.claudeConfigDir !== undefined && (typeof o.claudeConfigDir !== "string" || o.claudeConfigDir.trim() === "")) {
		throw new Error("CLAUDE_CONFIG_DIR must be non-empty when provided");
	}
	const next: Record<string, string | undefined> = {};
	for (const [key, value] of Object.entries(baseEnv)) {
		if (!STRIPPED_SET.has(key) && value !== undefined) next[key] = value;
	}
	next.CLAUDE_CODE_OAUTH_TOKEN = o.oauthToken;
	if (o.claudeConfigDir !== undefined) next.CLAUDE_CONFIG_DIR = o.claudeConfigDir;
	return next;
}

export const claudeSdkChildEnv = buildClaudeSdkChildEnv;

function buildClaudeSdkModels(modelIds: string[], providerId: string): Model<"anthropic-messages">[] {
	const catalog = new Map(anthropicProvider().getModels().map((model) => [model.id, model]));
	return [...new Set(modelIds)].map((modelId) => {
		const known = catalog.get(modelId);
		if (known !== undefined) return { ...known, provider: providerId };
		return {
			id: modelId,
			name: modelId,
			api: "anthropic-messages",
			provider: providerId,
			baseUrl: "https://api.anthropic.com",
			reasoning: true,
			input: ["text", "image"],
			cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
			contextWindow: 200_000,
			maxTokens: 64_000,
		};
	});
}

function errorAssistantMessage(model: Model<"anthropic-messages">, errorMessage: string): AssistantMessage {
	return { role: "assistant", content: [], api: model.api, provider: model.provider, model: model.id, usage: ZERO_USAGE, stopReason: "error", errorMessage, timestamp: Date.now() };
}

async function loadSdkProviderCtor(resolved?: ClaudeSdkResolvedAuth): Promise<ClaudeSdkProviderCtor> {
	if (typeof resolved?.ClaudeSdkProvider === "function") return resolved.ClaudeSdkProvider;
	const pkg = ["pi", "claude", "subscription"].join("-");
	const mod = (await import(/* @vite-ignore */ pkg)) as { ClaudeSdkProvider?: ClaudeSdkProviderCtor };
	if (typeof mod.ClaudeSdkProvider !== "function") throw new Error("pi-claude-subscription does not export ClaudeSdkProvider");
	return mod.ClaudeSdkProvider;
}

function createClaudeSdkStreams(resolved?: ClaudeSdkResolvedAuth): ProviderStreams {
	const streamSimple: ProviderStreams["streamSimple"] = (model, context, options) => {
		const out = createAssistantMessageEventStream();
		void (async () => {
			try {
				const SdkProvider = await loadSdkProviderCtor(resolved);
				const oauthToken = resolved?.oauthToken ?? process.env.CLAUDE_CODE_OAUTH_TOKEN;
				const claudeConfigDir = resolved?.claudeConfigDir ?? (process.env.CLAUDE_CONFIG_DIR || undefined);
				const childEnv = oauthToken
					? buildClaudeSdkChildEnv(process.env, { oauthToken, ...(claudeConfigDir ? { claudeConfigDir } : {}) })
					: undefined;
				const sdk = new SdkProvider({ ...(childEnv ? { childEnv } : {}), ...(resolved?.executablePath ? { pathToClaudeCodeExecutable: resolved.executablePath } : {}) });
				if (typeof sdk.streamSimple !== "function") throw new Error("ClaudeSdkProvider does not implement streamSimple");
				const inner = sdk.streamSimple(model, context, options);
				for await (const event of inner) out.push(event as Parameters<typeof out.push>[0]);
				out.end(await inner.result());
			} catch (error) {
				const msg = error instanceof Error ? error.message : String(error);
				const failed = errorAssistantMessage(model as Model<"anthropic-messages">, msg);
				out.push({ type: "error", reason: "error", error: failed });
				out.end(failed);
			}
		})();
		return out;
	};
	return { stream: streamSimple, streamSimple };
}

/** Builds a pi-ai Provider for anthropic-subscription (or claude-sdk) delegating lazily to ClaudeSdkProvider. */
export function buildClaudeSdkPiAiProvider(modelIds: string[], id = "anthropic-subscription", resolved?: ClaudeSdkResolvedAuth): Provider {
	return createProvider({
		id,
		name: "Anthropic (Claude Pro/Max)",
		auth: {
			apiKey: {
				name: "Claude Code OAuth token",
				resolve: async ({ ctx, credential, signal }) => {
					signal.throwIfAborted();
					if (credential?.key) return { auth: { apiKey: credential.key }, env: credential.env, source: "stored credential" };
					if (resolved?.oauthToken) return { auth: { apiKey: resolved.oauthToken }, source: "claude_sdk_token" };
					const value = await ctx.env("CLAUDE_CODE_OAUTH_TOKEN");
					return value ? { auth: { apiKey: value }, source: "CLAUDE_CODE_OAUTH_TOKEN" } : undefined;
				},
			},
		},
		models: buildClaudeSdkModels(modelIds, id),
		api: createClaudeSdkStreams(resolved),
	});
}
