import { execFile } from "node:child_process";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRedactor, DEFAULT_KEY_NAMES } from "./secret_redaction.ts";
import { parseBwrap, SYSTEM_FOLDERS } from "../test_support/bwrap_argv.ts";
import { openSandboxFixture, type SandboxFixture } from "../test_support/sandbox_launch_fixture.ts";
import { loadSandboxedTeamLeadArgv, loadTeamLeadAgentDir } from "../test_support/team_lead_sandbox_modules.ts";

const run = promisify(execFile);

const DURABLE_DIR = dirname(dirname(fileURLToPath(import.meta.url)));
const PRIORITY_DEV_DIR = dirname(dirname(DURABLE_DIR));
const BOARD_EXTENSION_FILE = join(PRIORITY_DEV_DIR, "team_lead_extension", "priority-board.ts");

const CLAUDE_OAUTH_TOKEN = "sk-ant-oat01-slice7-secret-token-987654";
const OPENROUTER_KEY = "or-key-slice7-openrouter-123456";
const CONFLICTING_ENV = {
	ANTHROPIC_API_KEY: "sk-ant-api-host-must-strip-111",
	ANTHROPIC_AUTH_TOKEN: "ant-auth-host-must-strip-222",
	CLAUDE_CODE_USE_BEDROCK: "1",
	CLAUDE_CODE_USE_VERTEX: "1",
	CLAUDE_CODE_USE_FOUNDRY: "1",
};

let f: SandboxFixture;
let claudeExecPath: string;
let claudeConfigDir: string;

beforeEach(async () => {
	f = await openSandboxFixture();
	const jobDir = dirname(f.sessionDir);
	claudeConfigDir = join(jobDir, "claude-config");
	claudeExecPath = join(f.dir, "opt", "claude-cli", "bin", "claude");
	await mkdir(dirname(claudeExecPath), { recursive: true });
	await writeFile(claudeExecPath, "#!/bin/sh\nexit 0\n");
	await chmod(claudeExecPath, 0o755);

	await writeFile(
		f.envFile,
		[
			`OPENROUTER_API_KEY="${OPENROUTER_KEY}"`,
			`CLAUDE_CODE_OAUTH_TOKEN="${CLAUDE_OAUTH_TOKEN}"`,
			"ANTHROPIC_API_KEY=sk-ant-api-dotenv-333",
			"",
		].join("\n"),
	);

	await writeFile(
		f.piPath,
		[
			"#!/bin/sh",
			`for a in "$@"; do printf '%s\\0' "$a"; done > "${f.dir}/args.bin"`,
			`env > "${f.dir}/env.txt"`,
			`pwd > "${f.dir}/cwd.txt"`,
			`if [ -p /dev/fd/3 ]; then cat <&3 > "${f.dir}/fd3.txt"; exec 3<&-; fi`,
			`bash -c env > "${f.dir}/child-bash.txt"`,
			"",
		].join("\n"),
	);
	await chmod(f.piPath, 0o755);
});

afterEach(async () => {
	await f.close();
});

const read = (name: string) => readFile(join(f.dir, name), "utf8").catch(() => "");
const lines = (text: string) => text.split("\n").filter((line) => line !== "");

async function buildClaudeSdkArgv() {
	const teamLeadArgv = await loadSandboxedTeamLeadArgv();
	return teamLeadArgv({
		...f.sandboxedLaunchOptions,
		modelKeyEnv: ["CLAUDE_CODE_OAUTH_TOKEN"],
		piArgs: ["--provider", "anthropic-subscription", "--model", "claude-sonnet-4-6"],
		claudeSdk: {
			roExecutablePath: claudeExecPath,
			rwClaudeConfigDir: claudeConfigDir,
		},
		names: [],
		sessionFile: f.sessionFile,
		workDir: f.workDir,
	} as Parameters<typeof teamLeadArgv>[0]);
}

async function launchWithEnv(argv: string[], extraEnv: Record<string, string> = {}) {
	await run(argv[0] as string, argv.slice(1), {
		cwd: f.dir,
		env: {
			PATH: `${join(f.dir, "bin")}:${process.env.PATH ?? "/usr/bin:/bin"}`,
			HOME: f.home,
			...extraEnv,
		},
	});
	const seen = await f.seen();
	const childText = await read("child-bash.txt");
	const childNames = lines(childText).map((line) => line.slice(0, line.indexOf("=")));
	const pipeLines = lines(await read("fd3.txt"));
	return { env: seen?.env ?? {}, args: seen?.args ?? [], childText, childNames, pipeLines };
}

describe("teamLeadArgv with claudeSdk launch mounts in sandboxed mode", () => {
	it("ro-binds the claude executable, rw-binds per-job claude-config, and sets --setenv CLAUDE_CONFIG_DIR", async () => {
		const argv = await buildClaudeSdkArgv();
		expect(argv.join("\n")).not.toContain(CLAUDE_OAUTH_TOKEN);

		await launchWithEnv(argv, CONFLICTING_ENV);
		const calls = await f.bwrapCalls();
		expect(calls, "bwrap ran once").toHaveLength(1);
		const bwrapArgs = calls[0] as string[];
		expect(bwrapArgs.join("\n")).not.toContain(CLAUDE_OAUTH_TOKEN);

		const facts = parseBwrap(bwrapArgs);
		expect(facts.ro).toContainEqual(expect.objectContaining({ src: claudeExecPath, dest: claudeExecPath }));
		expect(facts.rw).toContainEqual(expect.objectContaining({ src: claudeConfigDir, dest: claudeConfigDir }));
		expect(facts.setenv.CLAUDE_CONFIG_DIR).toBe(claudeConfigDir);
		expect(facts.remountRo[0]?.index).toBeGreaterThan(Math.max(...facts.binds.map((bind) => bind.index)));

		const agentDir = (await loadTeamLeadAgentDir())(f.sessionFile);
		const allowed = new Set([
			...SYSTEM_FOLDERS,
			f.nvmDir,
			f.piInstall,
			f.workDir,
			f.sessionDir,
			join(dirname(f.sessionDir), "tmp"),
			join(f.template, "npm"),
			agentDir,
			claudeExecPath,
			claudeConfigDir,
		]);
		for (const bind of facts.binds) expect(allowed.has(bind.src), `unexpected bind ${bind.src}`).toBe(true);
	});

	it("strips ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, and CLAUDE_CODE_USE_BEDROCK while leaving OpenRouter launches working", async () => {
		const sdkSeen = await launchWithEnv(await buildClaudeSdkArgv(), {
			...CONFLICTING_ENV,
			CLAUDE_CODE_OAUTH_TOKEN: "host-leaked-oauth-token",
		});

		for (const forbidden of [
			"ANTHROPIC_API_KEY",
			"ANTHROPIC_AUTH_TOKEN",
			"CLAUDE_CODE_USE_BEDROCK",
			"CLAUDE_CODE_USE_VERTEX",
			"CLAUDE_CODE_USE_FOUNDRY",
			"CLAUDE_CODE_OAUTH_TOKEN",
		]) {
			expect(Object.keys(sdkSeen.env)).not.toContain(forbidden);
			expect(sdkSeen.childNames).not.toContain(forbidden);
		}
		expect(sdkSeen.env.CLAUDE_CONFIG_DIR).toBe(claudeConfigDir);

		const teamLeadArgv = await loadSandboxedTeamLeadArgv();
		const openRouterArgv = teamLeadArgv({
			...f.sandboxedLaunchOptions,
			modelKeyEnv: ["OPENROUTER_API_KEY"],
			names: [],
			sessionFile: f.sessionFile,
			workDir: f.workDir,
		});
		const orSeen = await launchWithEnv(openRouterArgv, CONFLICTING_ENV);
		expect(orSeen.env.PRIORITY_KEY_FD).toBe("3");
		expect(Object.keys(orSeen.env)).not.toContain("OPENROUTER_API_KEY");
		expect(orSeen.pipeLines).toEqual([`OPENROUTER_API_KEY=${OPENROUTER_KEY}`]);
	});

	it("delivers CLAUDE_CODE_OAUTH_TOKEN over fd 3 as a JSON claude_sdk_token entry and hides it from process env and child bash -c env", async () => {
		const seen = await launchWithEnv(await buildClaudeSdkArgv(), {
			CLAUDE_CODE_OAUTH_TOKEN: "host-leaked-oauth-token",
		});

		expect(seen.env.PRIORITY_KEY_FD).toBe("3");
		expect(Object.keys(seen.env)).not.toContain("CLAUDE_CODE_OAUTH_TOKEN");
		expect(JSON.stringify(seen.env)).not.toContain(CLAUDE_OAUTH_TOKEN);
		expect(seen.childNames).not.toContain("CLAUDE_CODE_OAUTH_TOKEN");
		expect(seen.childText).not.toContain(CLAUDE_OAUTH_TOKEN);

		expect(seen.pipeLines.length).toBeGreaterThanOrEqual(1);
		const parsed = seen.pipeLines
			.filter((line) => line.trim().startsWith("{"))
			.map((line) => JSON.parse(line) as Record<string, unknown>);
		expect(parsed).toContainEqual({
			kind: "claude_sdk_token",
			provider: "anthropic-subscription",
			oauthToken: CLAUDE_OAUTH_TOKEN,
			claudeConfigDir,
			executablePath: claudeExecPath,
		});
	});
});

describe("teamLeadArgv automatic claude-sdk.json and per-job CLAUDE_CONFIG_DIR resolution", () => {
	it("automatically resolves claude-sdk.json from agentTemplateDir, isolates per-job CLAUDE_CONFIG_DIR from sessionFile, and leaves OpenRouter launches untouched", async () => {
		const configPath = join(f.template, "claude-sdk.json");
		await writeFile(configPath, JSON.stringify({ pathToClaudeCodeExecutable: claudeExecPath }));

		const teamLeadArgv = await loadSandboxedTeamLeadArgv();

		// 1. anthropic-subscription launch WITHOUT manual o.claudeSdk
		const argv1 = teamLeadArgv({
			...f.sandboxedLaunchOptions,
			model: "anthropic-subscription/claude-sonnet-4-6",
			modelKeyEnv: ["CLAUDE_CODE_OAUTH_TOKEN"],
			piArgs: [],
			names: [],
			sessionFile: f.sessionFile,
			workDir: f.workDir,
		} as Parameters<typeof teamLeadArgv>[0]);
		expect(argv1.join("\n")).not.toContain(CLAUDE_OAUTH_TOKEN);

		const seen1 = await launchWithEnv(argv1, {
			...CONFLICTING_ENV,
			CLAUDE_CODE_OAUTH_TOKEN: "host-leaked-oauth-token",
		});
		const callsAfter1 = await f.bwrapCalls();
		expect(callsAfter1).toHaveLength(1);
		const facts1 = parseBwrap(callsAfter1[0]!);
		expect(facts1.ro).toContainEqual(expect.objectContaining({ src: claudeExecPath, dest: claudeExecPath }));
		expect(facts1.rw).toContainEqual(expect.objectContaining({ src: claudeConfigDir, dest: claudeConfigDir }));
		expect(facts1.setenv.CLAUDE_CONFIG_DIR).toBe(claudeConfigDir);
		for (const forbidden of [
			"ANTHROPIC_API_KEY",
			"ANTHROPIC_AUTH_TOKEN",
			"CLAUDE_CODE_USE_BEDROCK",
			"CLAUDE_CODE_USE_VERTEX",
			"CLAUDE_CODE_USE_FOUNDRY",
			"CLAUDE_CODE_OAUTH_TOKEN",
		]) {
			expect(Object.keys(seen1.env)).not.toContain(forbidden);
			expect(seen1.childNames).not.toContain(forbidden);
		}
		expect(seen1.env.CLAUDE_CONFIG_DIR).toBe(claudeConfigDir);
		const parsed1 = seen1.pipeLines
			.filter((line) => line.trim().startsWith("{"))
			.map((line) => JSON.parse(line) as Record<string, unknown>);
		expect(parsed1).toContainEqual({
			kind: "claude_sdk_token",
			provider: "anthropic-subscription",
			oauthToken: CLAUDE_OAUTH_TOKEN,
			claudeConfigDir,
			executablePath: claudeExecPath,
		});

		// 2. Second job with a distinct sessionFile and claude-sdk alias gets its own per-job CLAUDE_CONFIG_DIR
		const jobDir2 = join(f.dir, "jobs", "team-lead-2");
		const workDir2 = join(jobDir2, "work");
		const sessionDir2 = join(jobDir2, "session");
		const sessionFile2 = join(sessionDir2, "team-lead-2.jsonl");
		const claudeConfigDir2 = join(jobDir2, "claude-config");
		await mkdir(workDir2, { recursive: true });
		await mkdir(sessionDir2, { recursive: true });
		expect(claudeConfigDir2).not.toBe(claudeConfigDir);

		const argv2 = teamLeadArgv({
			...f.sandboxedLaunchOptions,
			model: "claude-sdk/claude-sonnet-4-6",
			modelKeyEnv: ["CLAUDE_CODE_OAUTH_TOKEN"],
			piArgs: [],
			names: [],
			sessionFile: sessionFile2,
			workDir: workDir2,
		} as Parameters<typeof teamLeadArgv>[0]);

		const seen2 = await launchWithEnv(argv2, CONFLICTING_ENV);
		const callsAfter2 = await f.bwrapCalls();
		expect(callsAfter2).toHaveLength(2);
		const facts2 = parseBwrap(callsAfter2[1]!);
		expect(facts2.ro).toContainEqual(expect.objectContaining({ src: claudeExecPath, dest: claudeExecPath }));
		expect(facts2.rw).toContainEqual(expect.objectContaining({ src: claudeConfigDir2, dest: claudeConfigDir2 }));
		expect(facts2.rw).not.toContainEqual(expect.objectContaining({ src: claudeConfigDir }));
		expect(facts2.setenv.CLAUDE_CONFIG_DIR).toBe(claudeConfigDir2);
		expect(seen2.env.CLAUDE_CONFIG_DIR).toBe(claudeConfigDir2);
		for (const forbidden of [
			"ANTHROPIC_API_KEY",
			"ANTHROPIC_AUTH_TOKEN",
			"CLAUDE_CODE_USE_BEDROCK",
			"CLAUDE_CODE_USE_VERTEX",
			"CLAUDE_CODE_USE_FOUNDRY",
			"CLAUDE_CODE_OAUTH_TOKEN",
		]) {
			expect(Object.keys(seen2.env)).not.toContain(forbidden);
			expect(seen2.childNames).not.toContain(forbidden);
		}
		const parsed2 = seen2.pipeLines
			.filter((line) => line.trim().startsWith("{"))
			.map((line) => JSON.parse(line) as Record<string, unknown>);
		expect(parsed2).toContainEqual(
			expect.objectContaining({
				kind: "claude_sdk_token",
				oauthToken: CLAUDE_OAUTH_TOKEN,
				claudeConfigDir: claudeConfigDir2,
				executablePath: claudeExecPath,
			}),
		);

		// 3. OpenRouter launch sharing the SAME agentTemplateDir containing claude-sdk.json does NOT activate claudeSdk stripping or mounts
		const openRouterArgv = teamLeadArgv({
			...f.sandboxedLaunchOptions,
			model: "openrouter/deepseek/deepseek-v4-pro-0813",
			modelKeyEnv: ["OPENROUTER_API_KEY"],
			piArgs: [],
			names: [],
			sessionFile: f.sessionFile,
			workDir: f.workDir,
		} as Parameters<typeof teamLeadArgv>[0]);
		const orSeen = await launchWithEnv(openRouterArgv, CONFLICTING_ENV);
		const callsAfter3 = await f.bwrapCalls();
		expect(callsAfter3).toHaveLength(3);
		const facts3 = parseBwrap(callsAfter3[2]!);
		expect(facts3.ro).not.toContainEqual(expect.objectContaining({ src: claudeExecPath }));
		expect(facts3.rw).not.toContainEqual(expect.objectContaining({ src: claudeConfigDir }));
		expect(facts3.setenv.CLAUDE_CONFIG_DIR).toBeUndefined();
		expect(orSeen.env.CLAUDE_CONFIG_DIR).toBeUndefined();
		expect(orSeen.env.ANTHROPIC_API_KEY).toBe(CONFLICTING_ENV.ANTHROPIC_API_KEY);
		expect(orSeen.pipeLines).toEqual([`OPENROUTER_API_KEY=${OPENROUTER_KEY}`]);
	});
});

describe("priority-board.ts fd-3 claude_sdk_token handling and redaction", () => {
	it("consumes fd-3 claude_sdk_token once, closes fd 3, stores sealed config for ClaudeSdkProvider childEnv without writing process.env, and redacts token", async () => {
		const CHILD = `
const fs = require("node:fs");
const [url] = process.argv.slice(1);
(async () => {
  const registered = [];
  const emitted = [];
  const symbolsBefore = new Set(Object.getOwnPropertySymbols(globalThis));
  const { default: extension } = await import(url);
  await extension({
    events: { on() {}, emit: (channel, data) => emitted.push({ channel, data }) },
    registerTool() {},
    on() {},
    registerProvider: (...args) => registered.push(args),
  });
  let openAfter = false;
  try { fs.fstatSync(3); openAfter = true; } catch {}
  const newSymbols = {};
  for (const sym of Object.getOwnPropertySymbols(globalThis)) {
    if (symbolsBefore.has(sym)) continue;
    const key = Symbol.keyFor(sym);
    if (!key || key === "priority-board:sigusr1") continue;
    newSymbols[key] = globalThis[sym];
  }
  console.log(JSON.stringify({
    registered,
    emitted,
    newSymbols,
    openAfter,
    marker: process.env.PRIORITY_KEY_FD ?? null,
    envOauthToken: process.env.CLAUDE_CODE_OAUTH_TOKEN ?? null,
    envConfigDir: process.env.CLAUDE_CONFIG_DIR ?? null,
  }));
  process.exit(0);
})();
`;
		const fd3Payload =
			JSON.stringify({
				kind: "claude_sdk_token",
				provider: "anthropic-subscription",
				oauthToken: CLAUDE_OAUTH_TOKEN,
				claudeConfigDir,
				executablePath: claudeExecPath,
			}) + "\n";

		const args = [process.execPath, "--inspect-port=0", "-e", CHILD, pathToFileURL(BOARD_EXTENSION_FILE).href];
		const { stdout } = await run(
			"bash",
			["-c", 'exec "$@" 3< <(printf \'%s\' "$PIPE_TEXT")', "bash", ...args],
			{
				env: {
					PATH: process.env.PATH ?? "",
					PIPE_TEXT: fd3Payload,
					PRIORITY_KEY_FD: "3",
					ANTHROPIC_API_KEY: "sk-ant-api-should-not-leak",
				},
				timeout: 20_000,
			},
		);

		const result = JSON.parse(stdout.trim().split("\n").at(-1) as string) as {
			registered: [string, Record<string, unknown>][];
			emitted: { channel: string; data: unknown }[];
			newSymbols: Record<string, unknown>;
			openAfter: boolean;
			marker: string | null;
			envOauthToken: string | null;
			envConfigDir: string | null;
		};

		expect(result.openAfter).toBe(false);
		expect(result.marker).toBeNull();
		expect(result.envOauthToken).toBeNull();

		const sealedPayloads: unknown[] = [
			...result.registered.map(([, cfg]) => cfg),
			...result.emitted.map((e) => e.data),
			...Object.values(result.newSymbols),
		];
		const matchingSealed = sealedPayloads.filter((payload) => {
			const text = JSON.stringify(payload) ?? "";
			return text.includes(CLAUDE_OAUTH_TOKEN) && text.includes(claudeConfigDir);
		});
		expect(
			matchingSealed.length,
			"priority-board.ts must store or register sealed claude_sdk_token config for ClaudeSdkProvider childEnv",
		).toBeGreaterThan(0);

		// Verify redaction covers CLAUDE_CODE_OAUTH_TOKEN
		expect(DEFAULT_KEY_NAMES).toContain("CLAUDE_CODE_OAUTH_TOKEN");
		const redactor = createRedactor({ env: { CLAUDE_CODE_OAUTH_TOKEN: CLAUDE_OAUTH_TOKEN } });
		expect(redactor.redact(`token=${CLAUDE_OAUTH_TOKEN}`)).toBe("token=[secret]");
	});

	it("wires streamSimple on pi.registerProvider to invoke ClaudeSdkProvider with sealed childEnv and preserves Pi tool calls without mutating process.env", async () => {
		const CHILD = `
const fs = require("node:fs");
const { registerHooks } = require("node:module");
const [url] = process.argv.slice(1);

const sdkCalls = [];
const zeroUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
globalThis.__priorityTestSdk = {
  create(cfg) {
    return {
      streamSimple(model, context, options) {
        sdkCalls.push({ cfg, model, context, options });
        const toolCall = { type: "toolCall", id: "tc-board-1", name: "board", arguments: { action: "list_threads" } };
        const finalMsg = {
          role: "assistant",
          content: [{ type: "text", text: "Listing board threads." }, toolCall],
          api: model.api,
          provider: model.provider,
          model: model.id,
          usage: zeroUsage,
          stopReason: "toolUse",
          timestamp: 42,
        };
        async function* gen() {
          yield { type: "start", partial: { ...finalMsg, content: [] } };
          yield { type: "text_delta", contentIndex: 0, delta: "Listing board threads.", partial: { ...finalMsg, content: [{ type: "text", text: "Listing board threads." }] } };
          yield { type: "toolcall_end", contentIndex: 1, toolCall, partial: finalMsg };
          yield { type: "done", reason: "toolUse", message: finalMsg };
        }
        const iter = gen();
        iter.result = async () => finalMsg;
        return iter;
      },
    };
  },
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "pi-claude-subscription") {
      return { shortCircuit: true, url: "virtual:pi-claude-subscription-child" };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "virtual:pi-claude-subscription-child") {
      return {
        shortCircuit: true,
        format: "module",
        source: "export class ClaudeSdkProvider { constructor(cfg) { return globalThis.__priorityTestSdk.create(cfg); } }",
      };
    }
    return nextLoad(url, context);
  },
});

(async () => {
  const registered = [];
  const { default: extension } = await import(url);
  await extension({
    events: { on() {}, emit() {} },
    registerTool() {},
    on() {},
    registerProvider: (name, cfg) => registered.push([name, cfg]),
  });

  const entry = registered.find(([name]) => name === "anthropic-subscription");
  const cfg = entry ? entry[1] : undefined;
  const hasStreamSimple = typeof (cfg && cfg.streamSimple) === "function";

  let events = [];
  let finalResult = null;
  let streamError = null;
  const testTools = [
    { name: "board", description: "Board tool", parameters: { type: "object", properties: {} } },
    { name: "read", description: "Read file", parameters: { type: "object", properties: {} } },
  ];
  if (hasStreamSimple) {
    try {
      const model = {
        id: "claude-sonnet-4-6",
        name: "claude-sonnet-4-6",
        api: cfg.api || "anthropic-messages",
        provider: "anthropic-subscription",
        baseUrl: "https://api.anthropic.com",
        reasoning: true,
        input: ["text"],
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: 200000,
        maxTokens: 64000,
      };
      const context = {
        messages: [{ role: "user", content: "Check board threads", timestamp: 1 }],
        tools: testTools,
      };
      const stream = cfg.streamSimple(model, context, { maxTokens: 512 });
      for await (const ev of stream) events.push(ev);
      finalResult = await stream.result();
    } catch (err) {
      streamError = String(err);
    }
  }

  console.log(JSON.stringify({
    registeredProviderNames: registered.map(([n]) => n),
    registeredApi: cfg ? cfg.api ?? null : null,
    hasStreamSimple,
    sdkCalls,
    events,
    finalResult,
    streamError,
    envOauthToken: process.env.CLAUDE_CODE_OAUTH_TOKEN ?? null,
    envConfigDir: process.env.CLAUDE_CONFIG_DIR ?? null,
    envAnthropicApiKey: process.env.ANTHROPIC_API_KEY ?? null,
  }));
  process.exit(0);
})();
`;
		const fd3Payload =
			JSON.stringify({
				kind: "claude_sdk_token",
				provider: "anthropic-subscription",
				oauthToken: CLAUDE_OAUTH_TOKEN,
				claudeConfigDir,
				executablePath: claudeExecPath,
			}) + "\n";

		const args = [process.execPath, "--inspect-port=0", "-e", CHILD, pathToFileURL(BOARD_EXTENSION_FILE).href];
		const { stdout } = await run(
			"bash",
			["-c", 'exec "$@" 3< <(printf \'%s\' "$PIPE_TEXT")', "bash", ...args],
			{
				env: {
					PATH: process.env.PATH ?? "",
					PIPE_TEXT: fd3Payload,
					PRIORITY_KEY_FD: "3",
					...CONFLICTING_ENV,
				},
				timeout: 20_000,
			},
		);

		const result = JSON.parse(stdout.trim().split("\n").at(-1) as string) as {
			registeredProviderNames: string[];
			registeredApi: string | null;
			hasStreamSimple: boolean;
			sdkCalls: {
				cfg: { childEnv?: Record<string, string | undefined>; pathToClaudeCodeExecutable?: string };
				model: Record<string, unknown>;
				context: { tools?: unknown[] };
				options: Record<string, unknown>;
			}[];
			events: { type?: string }[];
			finalResult: { stopReason?: string; content?: unknown[] } | null;
			streamError: string | null;
			envOauthToken: string | null;
			envConfigDir: string | null;
			envAnthropicApiKey: string | null;
		};

		expect(result.registeredProviderNames).toContain("anthropic-subscription");
		expect(result.hasStreamSimple).toBe(true);
		expect(result.registeredApi).toBe("anthropic-messages");
		expect(result.streamError).toBeNull();
		expect(result.sdkCalls).toHaveLength(1);

		const sdkCall = result.sdkCalls[0]!;
		expect(sdkCall.cfg.pathToClaudeCodeExecutable).toBe(claudeExecPath);
		expect(sdkCall.cfg.childEnv?.CLAUDE_CODE_OAUTH_TOKEN).toBe(CLAUDE_OAUTH_TOKEN);
		expect(sdkCall.cfg.childEnv?.CLAUDE_CONFIG_DIR).toBe(claudeConfigDir);
		for (const stripped of Object.keys(CONFLICTING_ENV)) {
			expect(Object.keys(sdkCall.cfg.childEnv ?? {})).not.toContain(stripped);
			expect(sdkCall.cfg.childEnv?.[stripped]).toBeUndefined();
		}

		// process.env in the extension host must never be mutated
		expect(result.envOauthToken).toBeNull();
		expect(result.envAnthropicApiKey).toBe(CONFLICTING_ENV.ANTHROPIC_API_KEY);

		// Pi tool context and streamed toolCall events are preserved end-to-end
		expect(sdkCall.context.tools).toHaveLength(2);
		expect(result.events.some((ev) => ev.type === "toolcall_end")).toBe(true);
		expect(result.finalResult?.stopReason).toBe("toolUse");
	});
});
