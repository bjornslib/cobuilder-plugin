import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AssistantMessage, Provider } from "@earendil-works/pi-ai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { realModels } from "../conversation_host/orchestrator_model.ts";
import { getProvider } from "./provider_registry.ts";

type ClaudeSdkLaunchMounts = {
	roExecutablePath: string;
	rwClaudeConfigDir: string;
};

type ClaudeSdkFd3Entry = {
	kind: "claude_sdk_token";
	provider: "anthropic-subscription";
	oauthToken: string;
	claudeConfigDir: string;
	executablePath: string;
};

type ResolveClaudeSdkLaunch = (o: {
	claudeSdkConfigPath: string;
	jobDir: string;
	oauthToken: string;
}) => { mounts: ClaudeSdkLaunchMounts; fd3Entry: ClaudeSdkFd3Entry };

type BuildClaudeSdkChildEnv = (
	baseEnv: Record<string, string | undefined>,
	o: { oauthToken: string; claudeConfigDir?: string },
) => Record<string, string | undefined>;

type StubClaudeSdkProviderConstructor = new (cfg: {
	childEnv?: Record<string, string | undefined>;
	pathToClaudeCodeExecutable?: string;
}) => {
	streamSimple: (
		model: unknown,
		context: unknown,
		options?: unknown,
	) => AsyncIterable<unknown> & { result(): Promise<AssistantMessage> };
};

type BuildClaudeSdkPiAiProvider = (
	modelIds: string[],
	id?: string,
	resolved?: {
		oauthToken?: string;
		claudeConfigDir?: string;
		executablePath?: string;
		ClaudeSdkProvider?: StubClaudeSdkProviderConstructor;
	},
) => Provider;

type ClaudeSdkAuthModule = {
	resolveClaudeSdkLaunch?: ResolveClaudeSdkLaunch;
	buildClaudeSdkChildEnv?: BuildClaudeSdkChildEnv;
	claudeSdkChildEnv?: BuildClaudeSdkChildEnv;
	buildClaudeSdkPiAiProvider?: BuildClaudeSdkPiAiProvider;
};

const SPECIFIER = ["./claude_sdk_auth", "ts"].join(".");

/** Loads claude_sdk_auth.ts dynamically so missing implementation fails on assertions, never on module collection. */
async function loadClaudeSdkAuth(): Promise<ClaudeSdkAuthModule> {
	return (await import(/* @vite-ignore */ SPECIFIER).catch((error: unknown) => {
		if (/Cannot find module|Failed to load url|Failed to resolve|ENOENT/i.test(String(error))) return {};
		throw error;
	})) as ClaudeSdkAuthModule;
}

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), prefix));
	tempDirs.push(dir);
	return dir;
}

afterEach(async () => {
	vi.unstubAllEnvs();
	for (const dir of tempDirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

describe("resolveClaudeSdkLaunch", () => {
	it("reads pathToClaudeCodeExecutable from claude-sdk.json, validates it exists, and returns mounts and fd3Entry", async () => {
		const mod = await loadClaudeSdkAuth();
		expect(typeof mod.resolveClaudeSdkLaunch).toBe("function");

		const dir = await makeTempDir("claude-sdk-launch-");
		const execPath = join(dir, "bin", "claude");
		const configPath = join(dir, "claude-sdk.json");
		const jobDir = join(dir, "jobs", "team-lead-1");
		const oauthToken = "sk-ant-oat01-valid-token-123456";
		await mkdir(join(dir, "bin"), { recursive: true });
		await mkdir(jobDir, { recursive: true });
		await writeFile(execPath, "#!/bin/sh\nexit 0\n");
		await chmod(execPath, 0o755);
		await writeFile(configPath, JSON.stringify({ pathToClaudeCodeExecutable: execPath }));

		const resolved = mod.resolveClaudeSdkLaunch!({
			claudeSdkConfigPath: configPath,
			jobDir,
			oauthToken,
		});

		const expectedConfigDir = join(jobDir, "claude-config");
		expect(resolved.mounts).toEqual({
			roExecutablePath: execPath,
			rwClaudeConfigDir: expectedConfigDir,
		});
		expect(resolved.fd3Entry).toEqual({
			kind: "claude_sdk_token",
			provider: "anthropic-subscription",
			oauthToken,
			claudeConfigDir: expectedConfigDir,
			executablePath: execPath,
		});
	});

	it("refuses missing or invalid claude-sdk.json with clear errors", async () => {
		const mod = await loadClaudeSdkAuth();
		expect(typeof mod.resolveClaudeSdkLaunch).toBe("function");

		const dir = await makeTempDir("claude-sdk-invalid-");
		const jobDir = join(dir, "jobs", "team-lead-1");
		const missingPath = join(dir, "does-not-exist.json");
		expect(() =>
			mod.resolveClaudeSdkLaunch!({
				claudeSdkConfigPath: missingPath,
				jobDir,
				oauthToken: "sk-ant-oat01-token-123456",
			}),
		).toThrow(/claude-sdk\.json|does-not-exist|ENOENT/i);

		const badJsonPath = join(dir, "claude-sdk.json");
		await writeFile(badJsonPath, "{not valid json");
		expect(() =>
			mod.resolveClaudeSdkLaunch!({
				claudeSdkConfigPath: badJsonPath,
				jobDir,
				oauthToken: "sk-ant-oat01-token-123456",
			}),
		).toThrow(/claude-sdk\.json|json/i);
	});

	it("refuses missing pathToClaudeCodeExecutable, nonexistent executable, or empty oauthToken", async () => {
		const mod = await loadClaudeSdkAuth();
		expect(typeof mod.resolveClaudeSdkLaunch).toBe("function");

		const dir = await makeTempDir("claude-sdk-bad-fields-");
		const jobDir = join(dir, "jobs", "team-lead-1");
		const configPath = join(dir, "claude-sdk.json");

		await writeFile(configPath, JSON.stringify({}));
		expect(() =>
			mod.resolveClaudeSdkLaunch!({
				claudeSdkConfigPath: configPath,
				jobDir,
				oauthToken: "sk-ant-oat01-token-123456",
			}),
		).toThrow(/pathToClaudeCodeExecutable/i);

		const missingExec = join(dir, "missing-claude");
		await writeFile(configPath, JSON.stringify({ pathToClaudeCodeExecutable: missingExec }));
		expect(() =>
			mod.resolveClaudeSdkLaunch!({
				claudeSdkConfigPath: configPath,
				jobDir,
				oauthToken: "sk-ant-oat01-token-123456",
			}),
		).toThrow(/missing-claude|executable|ENOENT|exist/i);

		const realExec = join(dir, "claude");
		await writeFile(realExec, "#!/bin/sh\nexit 0\n");
		await chmod(realExec, 0o755);
		await writeFile(configPath, JSON.stringify({ pathToClaudeCodeExecutable: realExec }));

		for (const empty of ["", "   "]) {
			expect(() =>
				mod.resolveClaudeSdkLaunch!({
					claudeSdkConfigPath: configPath,
					jobDir,
					oauthToken: empty,
				}),
			).toThrow(/oauth|token/i);
		}
	});
});

describe("buildClaudeSdkChildEnv", () => {
	it("strips conflicting Anthropic/cloud keys, sets CLAUDE_CODE_OAUTH_TOKEN and CLAUDE_CONFIG_DIR without mutating baseEnv or process.env", async () => {
		const mod = await loadClaudeSdkAuth();
		const buildEnv = mod.buildClaudeSdkChildEnv ?? mod.claudeSdkChildEnv;
		expect(typeof buildEnv).toBe("function");

		const beforeOauth = process.env.CLAUDE_CODE_OAUTH_TOKEN;
		const beforeConfigDir = process.env.CLAUDE_CONFIG_DIR;

		const baseEnv: Record<string, string | undefined> = {
			PATH: "/usr/bin:/bin",
			HOME: "/jobs/lead-1/work",
			OPENROUTER_API_KEY: "or-key-keep-123456",
			ANTHROPIC_API_KEY: "sk-ant-api-must-strip",
			ANTHROPIC_AUTH_TOKEN: "ant-auth-must-strip",
			CLAUDE_CODE_USE_BEDROCK: "1",
			CLAUDE_CODE_USE_VERTEX: "1",
			CLAUDE_CODE_USE_FOUNDRY: "1",
			UNRELATED_FLAG: "keep-me",
		};
		const snapshot = { ...baseEnv };

		const childEnv = buildEnv!(baseEnv, {
			oauthToken: "sk-ant-oat01-child-secret-9876",
			claudeConfigDir: "/jobs/lead-1/claude-config",
		});

		expect(childEnv.CLAUDE_CODE_OAUTH_TOKEN).toBe("sk-ant-oat01-child-secret-9876");
		expect(childEnv.CLAUDE_CONFIG_DIR).toBe("/jobs/lead-1/claude-config");

		for (const stripped of [
			"ANTHROPIC_API_KEY",
			"ANTHROPIC_AUTH_TOKEN",
			"CLAUDE_CODE_USE_BEDROCK",
			"CLAUDE_CODE_USE_VERTEX",
			"CLAUDE_CODE_USE_FOUNDRY",
		]) {
			expect(Object.keys(childEnv)).not.toContain(stripped);
			expect(childEnv[stripped]).toBeUndefined();
		}

		expect(childEnv.PATH).toBe("/usr/bin:/bin");
		expect(childEnv.HOME).toBe("/jobs/lead-1/work");
		expect(childEnv.OPENROUTER_API_KEY).toBe("or-key-keep-123456");
		expect(childEnv.UNRELATED_FLAG).toBe("keep-me");

		expect(baseEnv).toEqual(snapshot);
		expect(process.env.CLAUDE_CODE_OAUTH_TOKEN).toBe(beforeOauth);
		expect(process.env.CLAUDE_CONFIG_DIR).toBe(beforeConfigDir);
	});

	it("strips conflicting Anthropic/cloud keys and sets CLAUDE_CODE_OAUTH_TOKEN even when claudeConfigDir is omitted", async () => {
		const mod = await loadClaudeSdkAuth();
		const buildEnv = mod.buildClaudeSdkChildEnv ?? mod.claudeSdkChildEnv;
		expect(typeof buildEnv).toBe("function");

		const beforeOauth = process.env.CLAUDE_CODE_OAUTH_TOKEN;
		const beforeConfigDir = process.env.CLAUDE_CONFIG_DIR;
		const baseEnv: Record<string, string | undefined> = {
			PATH: "/usr/bin:/bin",
			ANTHROPIC_API_KEY: "sk-ant-api-must-strip",
			ANTHROPIC_AUTH_TOKEN: "ant-auth-must-strip",
			CLAUDE_CODE_USE_BEDROCK: "1",
			CLAUDE_CODE_USE_VERTEX: "1",
			CLAUDE_CODE_USE_FOUNDRY: "1",
			UNRELATED_FLAG: "keep-me",
		};
		const snapshot = { ...baseEnv };

		let childEnv: Record<string, string | undefined> | undefined;
		let thrown: unknown;
		try {
			childEnv = buildEnv!(baseEnv, { oauthToken: "sk-ant-oat01-no-config-dir" });
		} catch (error) {
			thrown = error;
		}

		expect(thrown).toBeUndefined();
		expect(childEnv?.CLAUDE_CODE_OAUTH_TOKEN).toBe("sk-ant-oat01-no-config-dir");
		expect(childEnv?.CLAUDE_CONFIG_DIR).toBeUndefined();
		for (const stripped of [
			"ANTHROPIC_API_KEY",
			"ANTHROPIC_AUTH_TOKEN",
			"CLAUDE_CODE_USE_BEDROCK",
			"CLAUDE_CODE_USE_VERTEX",
			"CLAUDE_CODE_USE_FOUNDRY",
		]) {
			expect(Object.keys(childEnv ?? {})).not.toContain(stripped);
			expect(childEnv?.[stripped]).toBeUndefined();
		}
		expect(childEnv?.UNRELATED_FLAG).toBe("keep-me");
		expect(baseEnv).toEqual(snapshot);
		expect(process.env.CLAUDE_CODE_OAUTH_TOKEN).toBe(beforeOauth);
		expect(process.env.CLAUDE_CONFIG_DIR).toBe(beforeConfigDir);
	});
});

describe("provider_registry and orchestrator_model for anthropic-subscription", () => {
	it("realModels builds a valid pi-ai provider under anthropic-subscription with streamSimple and no network calls", () => {
		const def = getProvider("anthropic-subscription");
		expect(def).toBeDefined();
		const direct = def!.buildPiAiProvider(["claude-sonnet-4-6"]);
		expect(direct.id).toBe("anthropic-subscription");
		expect(typeof direct.streamSimple).toBe("function");
		expect(direct.getModels().map((m) => m.id)).toContain("claude-sonnet-4-6");

		const models = realModels([{ provider: "anthropic-subscription", modelId: "claude-sonnet-4-6" }]);
		const provider = models.getProvider("anthropic-subscription");
		expect(provider).toBeDefined();
		expect(provider?.id).toBe("anthropic-subscription");
		expect(typeof provider?.streamSimple).toBe("function");
		expect(typeof models.streamSimple).toBe("function");

		const model = models.getModel("anthropic-subscription", "claude-sonnet-4-6");
		expect(model).toBeDefined();
		expect(model?.id).toBe("claude-sonnet-4-6");
		expect(model?.provider).toBe("anthropic-subscription");

		const aliasDef = getProvider("claude-sdk");
		if (aliasDef !== undefined) {
			const aliasModels = realModels([{ provider: "claude-sdk", modelId: "claude-sonnet-4-6" }]);
			const aliasProvider = aliasModels.getProvider("claude-sdk");
			expect(aliasProvider).toBeDefined();
			expect(typeof aliasProvider?.streamSimple).toBe("function");
		}
	});
});

describe("buildClaudeSdkPiAiProvider streamSimple with ClaudeSdkProvider", () => {
	it("passes sealed childEnv (even without claudeConfigDir) and forwards Pi tools/context through ClaudeSdkProvider.streamSimple without mutating process.env", async () => {
		const mod = await loadClaudeSdkAuth();
		expect(typeof mod.buildClaudeSdkPiAiProvider).toBe("function");

		const recorded: {
			cfg: { childEnv?: Record<string, string | undefined>; pathToClaudeCodeExecutable?: string };
			model: unknown;
			context: unknown;
			options: unknown;
		}[] = [];

		const zeroUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
		class StubClaudeSdkProvider {
			readonly cfg: { childEnv?: Record<string, string | undefined>; pathToClaudeCodeExecutable?: string };
			constructor(cfg: { childEnv?: Record<string, string | undefined>; pathToClaudeCodeExecutable?: string }) {
				this.cfg = cfg;
			}
			streamSimple(model: unknown, context: unknown, options?: unknown) {
				const typedModel = model as { api: AssistantMessage["api"]; provider: string; id: string };
				recorded.push({ cfg: this.cfg, model, context, options });
				const toolCall = { type: "toolCall" as const, id: "call-1", name: "board", arguments: { action: "get_channels" } };
				const finalMsg: AssistantMessage = {
					role: "assistant",
					content: [{ type: "text", text: "Checking board." }, toolCall],
					api: typedModel.api,
					provider: typedModel.provider,
					model: typedModel.id,
					usage: zeroUsage,
					stopReason: "toolUse",
					timestamp: 1234,
				};
				async function* gen() {
					yield { type: "start", partial: { ...finalMsg, content: [] } };
					yield { type: "text_delta", contentIndex: 0, delta: "Checking board.", partial: { ...finalMsg, content: [{ type: "text", text: "Checking board." }] } };
					yield { type: "toolcall_end", contentIndex: 1, toolCall, partial: finalMsg };
					yield { type: "done", reason: "toolUse", message: finalMsg };
				}
				const iter = gen() as AsyncGenerator<unknown> & { result(): Promise<AssistantMessage> };
				iter.result = async () => finalMsg;
				return iter;
			}
		}

		vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-api-host-must-strip");
		vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "ant-auth-host-must-strip");
		vi.stubEnv("CLAUDE_CODE_USE_BEDROCK", "1");
		vi.stubEnv("CLAUDE_CODE_USE_VERTEX", "1");
		vi.stubEnv("CLAUDE_CODE_USE_FOUNDRY", "1");
		delete process.env.CLAUDE_CODE_OAUTH_TOKEN;
		delete process.env.CLAUDE_CONFIG_DIR;

		const oauthToken = "sk-ant-oat01-stream-test-1234";
		const claudeConfigDir = "/jobs/lead-stream/claude-config";
		const executablePath = "/opt/claude/bin/claude";

		// 1. With claudeConfigDir + executablePath + Pi tools/context
		const providerWithDir = mod.buildClaudeSdkPiAiProvider!(["claude-sonnet-4-6"], "anthropic-subscription", {
			oauthToken,
			claudeConfigDir,
			executablePath,
			ClaudeSdkProvider: StubClaudeSdkProvider,
		});
		const model = providerWithDir.getModels()[0]!;
		const piTools = [
			{ name: "board", description: "Shared board", parameters: { type: "object", properties: {} } },
			{ name: "bash", description: "Run shell", parameters: { type: "object", properties: {} } },
		];
		const context = {
			messages: [{ role: "user" as const, content: "Check board channels", timestamp: 100 }],
			tools: piTools,
		} as unknown as Parameters<Provider["streamSimple"]>[1];

		const stream1 = providerWithDir.streamSimple(model, context, { maxTokens: 1024 });
		const events1: unknown[] = [];
		for await (const event of stream1) events1.push(event);
		const result1 = await stream1.result();

		expect(result1.errorMessage).toBeUndefined();
		expect(recorded).toHaveLength(1);
		const call1 = recorded[0]!;
		expect(call1.cfg.pathToClaudeCodeExecutable).toBe(executablePath);
		expect(call1.cfg.childEnv?.CLAUDE_CODE_OAUTH_TOKEN).toBe(oauthToken);
		expect(call1.cfg.childEnv?.CLAUDE_CONFIG_DIR).toBe(claudeConfigDir);
		for (const stripped of [
			"ANTHROPIC_API_KEY",
			"ANTHROPIC_AUTH_TOKEN",
			"CLAUDE_CODE_USE_BEDROCK",
			"CLAUDE_CODE_USE_VERTEX",
			"CLAUDE_CODE_USE_FOUNDRY",
		]) {
			expect(Object.keys(call1.cfg.childEnv ?? {})).not.toContain(stripped);
			expect(call1.cfg.childEnv?.[stripped]).toBeUndefined();
		}
		expect(call1.context).toBe(context);
		expect((call1.context as { tools?: unknown }).tools).toEqual(piTools);
		expect(events1.some((e) => (e as { type?: string }).type === "toolcall_end")).toBe(true);
		expect(result1.stopReason).toBe("toolUse");
		expect(result1.content).toEqual(expect.arrayContaining([expect.objectContaining({ type: "toolCall", name: "board" })]));

		// process.env must remain untouched
		expect(process.env.CLAUDE_CODE_OAUTH_TOKEN).toBeUndefined();
		expect(process.env.CLAUDE_CONFIG_DIR).toBeUndefined();
		expect(process.env.ANTHROPIC_API_KEY).toBe("sk-ant-api-host-must-strip");

		// 2. Without claudeConfigDir: childEnv must STILL strip conflicting keys and deliver CLAUDE_CODE_OAUTH_TOKEN
		const providerNoDir = mod.buildClaudeSdkPiAiProvider!(["claude-sonnet-4-6"], "anthropic-subscription", {
			oauthToken,
			ClaudeSdkProvider: StubClaudeSdkProvider,
		});
		const stream2 = providerNoDir.streamSimple(model, context);
		for await (const _ of stream2) {
			// drain
		}
		const result2 = await stream2.result();

		expect(result2.errorMessage).toBeUndefined();
		expect(recorded).toHaveLength(2);
		const call2 = recorded[1]!;
		expect(call2.cfg.childEnv).toBeDefined();
		expect(call2.cfg.childEnv?.CLAUDE_CODE_OAUTH_TOKEN).toBe(oauthToken);
		for (const stripped of [
			"ANTHROPIC_API_KEY",
			"ANTHROPIC_AUTH_TOKEN",
			"CLAUDE_CODE_USE_BEDROCK",
			"CLAUDE_CODE_USE_VERTEX",
			"CLAUDE_CODE_USE_FOUNDRY",
		]) {
			expect(Object.keys(call2.cfg.childEnv ?? {})).not.toContain(stripped);
			expect(call2.cfg.childEnv?.[stripped]).toBeUndefined();
		}
		expect(process.env.CLAUDE_CODE_OAUTH_TOKEN).toBeUndefined();
	});
});
