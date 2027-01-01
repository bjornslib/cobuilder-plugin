import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import type { Provider } from "@earendil-works/pi-ai";
import { afterEach, describe, expect, it } from "vitest";
import type { ProcessPort } from "../../../core/host_ports.ts";
import { modelRef, openRouterIgnore, realModels } from "../conversation_host/orchestrator_model.ts";
import { machineModelKeys } from "../model_settings/host_models.ts";
import { createRedactor, DEFAULT_KEY_NAMES } from "../secret_sharing/secret_redaction.ts";
import { stopReaderWrap } from "../stop_delivery/stop_reader_launch.ts";

const execFileAsync = promisify(execFile);

const DURABLE_DIR = dirname(dirname(fileURLToPath(import.meta.url)));
const PRIORITY_DEV_DIR = dirname(dirname(DURABLE_DIR));
const BOARD_EXTENSION_FILE = join(PRIORITY_DEV_DIR, "team_lead_extension", "priority-board.ts");
const STUDIO_HOST_SH = join(PRIORITY_DEV_DIR, "tools", "machines", "lightning_studio", "host.sh");

type StopReaderSpec = { llmProvider: string; baseUrl: string; keyVar: string };

type ProviderDefinition = {
	id: string;
	authKind: string;
	keyEnvVars: readonly string[];
	redactedEnvVars: readonly string[];
	stopReader?: StopReaderSpec;
	buildPiAiProvider(modelIds: string[], resolved?: unknown): Provider;
};

type ProviderRegistryModule = {
	getProvider?: (id: string) => ProviderDefinition | undefined;
	allProviders?: () => readonly ProviderDefinition[];
	allRegistryKeyEnvVars?: () => string[];
	allRedactedKeyEnvVars?: () => string[];
};

const SPECIFIER = ["./provider_registry", "ts"].join(".");

/** Loads provider_registry.ts dynamically so missing implementation fails on assertions, never on module collection. */
async function loadRegistry(): Promise<ProviderRegistryModule> {
	return (await import(/* @vite-ignore */ SPECIFIER).catch((error: unknown) => {
		if (/Cannot find module|Failed to load url|Failed to resolve/i.test(String(error))) return {};
		throw error;
	})) as ProviderRegistryModule;
}

function readHostFile(relPath: string): string {
	return readFileSync(join(DURABLE_DIR, relPath), "utf8");
}

const tempDirs: string[] = [];
afterEach(async () => {
	for (const dir of tempDirs.splice(0)) await rm(dir, { recursive: true, force: true });
});

describe("provider_registry central API", () => {
	it("exports getProvider, allProviders, allRegistryKeyEnvVars, and allRedactedKeyEnvVars", async () => {
		const reg = await loadRegistry();
		expect(typeof reg.getProvider).toBe("function");
		expect(typeof reg.allProviders).toBe("function");
		expect(typeof reg.allRegistryKeyEnvVars).toBe("function");
		expect(typeof reg.allRedactedKeyEnvVars).toBe("function");
	});

	it("registers all six providers and returns undefined for unknown ids", async () => {
		const reg = await loadRegistry();
		expect(typeof reg.allProviders).toBe("function");
		expect(typeof reg.getProvider).toBe("function");

		const listed = reg.allProviders!();
		const ids = listed.map((p) => p.id);
		expect(ids).toEqual(
			expect.arrayContaining([
				"openrouter",
				"nvidia",
				"ollama",
				"github-copilot",
				"anthropic-subscription",
				"amazon-bedrock",
			]),
		);
		expect(new Set(ids).size).toBe(ids.length);

		for (const id of ids) {
			const def = reg.getProvider!(id);
			expect(def?.id).toBe(id);
		}
		expect(reg.getProvider!("nosuchprovider")).toBeUndefined();
		expect(reg.getProvider!("")).toBeUndefined();
	});

	it("defines authKind, keyEnvVars, redactedEnvVars, and stopReader for openrouter, nvidia, and ollama", async () => {
		const reg = await loadRegistry();
		expect(typeof reg.getProvider).toBe("function");

		const openrouter = reg.getProvider!("openrouter");
		expect(openrouter).toMatchObject({
			id: "openrouter",
			authKind: "api_key",
			stopReader: { llmProvider: "openrouter", baseUrl: "https://openrouter.ai/api/v1", keyVar: "OPENROUTER_API_KEY" },
		});
		expect(openrouter?.keyEnvVars).toContain("OPENROUTER_API_KEY");
		expect(openrouter?.redactedEnvVars).toContain("OPENROUTER_API_KEY");

		const nvidia = reg.getProvider!("nvidia");
		expect(nvidia).toMatchObject({
			id: "nvidia",
			authKind: "api_key",
			stopReader: { llmProvider: "nvidia_nim", baseUrl: "https://integrate.api.nvidia.com/v1", keyVar: "NVIDIA_API_KEY" },
		});
		expect(nvidia?.keyEnvVars).toContain("NVIDIA_API_KEY");
		expect(nvidia?.redactedEnvVars).toContain("NVIDIA_API_KEY");

		const ollama = reg.getProvider!("ollama");
		expect(ollama).toMatchObject({
			id: "ollama",
			authKind: "api_key",
			stopReader: { llmProvider: "inception", baseUrl: "https://ollama.com/v1", keyVar: "OLLAMA_API_KEY" },
		});
		expect(ollama?.keyEnvVars).toContain("OLLAMA_API_KEY");
		expect(ollama?.redactedEnvVars).toContain("OLLAMA_API_KEY");
	});

	it("defines github-copilot, anthropic-subscription, and amazon-bedrock entries with authKind and redactedEnvVars", async () => {
		const reg = await loadRegistry();
		expect(typeof reg.getProvider).toBe("function");

		const copilot = reg.getProvider!("github-copilot");
		expect(copilot?.authKind).toBe("oauth_json");
		expect(Array.isArray(copilot?.keyEnvVars)).toBe(true);
		expect(Array.isArray(copilot?.redactedEnvVars)).toBe(true);
		expect(copilot?.redactedEnvVars.length).toBeGreaterThan(0);

		const claudeSdk = reg.getProvider!("anthropic-subscription");
		expect(claudeSdk?.authKind).toBe("claude_sdk_token");
		expect(claudeSdk?.redactedEnvVars).toContain("CLAUDE_CODE_OAUTH_TOKEN");

		const bedrock = reg.getProvider!("amazon-bedrock");
		expect(bedrock?.authKind).toBe("aws_bedrock_sso_or_bearer");
		expect(bedrock?.redactedEnvVars).toEqual(
			expect.arrayContaining(["AWS_BEARER_TOKEN_BEDROCK", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"]),
		);
	});

	it("aggregates deduplicated keyEnvVars and redactedEnvVars across providers", async () => {
		const reg = await loadRegistry();
		expect(typeof reg.allRegistryKeyEnvVars).toBe("function");
		expect(typeof reg.allRedactedKeyEnvVars).toBe("function");

		const keyVars = reg.allRegistryKeyEnvVars!();
		expect(new Set(keyVars).size).toBe(keyVars.length);
		expect(keyVars).toEqual(expect.arrayContaining(["OPENROUTER_API_KEY", "NVIDIA_API_KEY", "OLLAMA_API_KEY"]));

		const redactedVars = reg.allRedactedKeyEnvVars!();
		expect(new Set(redactedVars).size).toBe(redactedVars.length);
		expect(redactedVars).toEqual(
			expect.arrayContaining([
				"OPENROUTER_API_KEY",
				"NVIDIA_API_KEY",
				"OLLAMA_API_KEY",
				"CLAUDE_CODE_OAUTH_TOKEN",
				"AWS_BEARER_TOKEN_BEDROCK",
				"AWS_SECRET_ACCESS_KEY",
				"AWS_SESSION_TOKEN",
			]),
		);
	});
});

describe("buildPiAiProvider and realModels parity", () => {
	it("builds openrouter with unlisted model routing and matches realModels", async () => {
		const reg = await loadRegistry();
		expect(typeof reg.getProvider).toBe("function");

		const def = reg.getProvider!("openrouter")!;
		const customId = "custom/unlisted-slice4-test";
		const built = def.buildPiAiProvider([customId]);
		expect(built.id).toBe("openrouter");
		const builtModel = built.getModels().find((m) => m.id === customId);
		expect(builtModel).toBeDefined();
		expect(builtModel?.compat).toMatchObject({ openRouterRouting: { ignore: openRouterIgnore() } });

		const models = realModels([modelRef(`openrouter/${customId}`)]);
		expect(models.getModel("openrouter", customId)?.id).toBe(customId);
	});

	it("builds nvidia and ollama providers and matches realModels", async () => {
		const reg = await loadRegistry();
		expect(typeof reg.getProvider).toBe("function");

		const nv = reg.getProvider!("nvidia")!.buildPiAiProvider(["mistralai/mistral-large-4-1t-a52b"]);
		expect(nv.id).toBe("nvidia");

		const ol = reg.getProvider!("ollama")!.buildPiAiProvider(["glm-5.4"]);
		expect(ol.id).toBe("ollama");
		expect(ol.baseUrl).toBe("https://ollama.com/v1");
		expect(ol.getModels().map((m) => m.id)).toContain("glm-5.4");

		const models = realModels([
			modelRef("nvidia/mistralai/mistral-large-4-1t-a52b"),
			modelRef("ollama/glm-5.4"),
		]);
		expect(models.getProvider("nvidia")?.id).toBe("nvidia");
		expect(models.getModel("ollama", "glm-5.4")?.baseUrl).toBe("https://ollama.com/v1");
	});

	it("refuses unknown provider prefixes in realModels", () => {
		expect(() => realModels([modelRef("nosuchprovider/model-x")])).toThrow(/nosuchprovider/);
	});
});

describe("zero hardcoded 3-provider lists remain outside provider_registry", () => {
	it("orchestrator_model.ts delegates to provider_registry without 3-provider if/else branches", () => {
		const text = readHostFile("conversation_host/orchestrator_model.ts");
		expect(text).toMatch(/provider_registry/);
		expect(text).not.toMatch(/provider\s*===\s*["'](?:nvidia|openrouter|ollama)["']/);
	});

	it("host_models.ts derives machineModelKeys from provider_registry without hardcoded 3-provider regex", async () => {
		const text = readHostFile("model_settings/host_models.ts");
		expect(text).toMatch(/provider_registry/);
		expect(text).not.toContain("(OPENROUTER|NVIDIA|OLLAMA)_API_KEY");

		const reg = await loadRegistry();
		expect(typeof reg.allRegistryKeyEnvVars).toBe("function");
		const keyVars = reg.allRegistryKeyEnvVars!();

		const dir = await mkdtemp(join(tmpdir(), "slice4-host-models-"));
		tempDirs.push(dir);
		await writeFile(
			join(dir, ".env"),
			keyVars.map((name) => `${name}=val-${name}`).join("\n") + "\n",
		);
		const realPort: ProcessPort = {
			run: async ([program, ...args]) => {
				const { stdout } = await execFileAsync(program as string, args, { encoding: "utf8" });
				return { exitCode: 0, stdout, stderr: "" };
			},
		};
		const found = await machineModelKeys(realPort, undefined, dir);
		expect(found.sort()).toEqual([...keyVars].sort());
	});

	it("team_lead_launch.sh and team_lead_launch.ts contain no hardcoded 3-provider key list", () => {
		const shText = readHostFile("secret_sharing/team_lead_launch.sh");
		const tsText = readHostFile("secret_sharing/team_lead_launch.ts");
		expect(tsText).toMatch(/provider_registry/);
		expect(shText).not.toMatch(/OPENROUTER_API_KEY\s+NVIDIA_API_KEY\s+OLLAMA_API_KEY/);
		expect(shText).not.toMatch(/1:OPENROUTER_API_KEY\s*\|\s*1:NVIDIA_API_KEY\s*\|\s*1:OLLAMA_API_KEY/);
	});

	it("stop_reader_launch.ts reads stop-reader metadata from provider_registry without READER_PROVIDERS", () => {
		const text = readHostFile("stop_delivery/stop_reader_launch.ts");
		expect(text).toMatch(/provider_registry/);
		expect(text).not.toMatch(/\bREADER_PROVIDERS\b/);
		expect(text).not.toContain("https://integrate.api.nvidia.com/v1");

		const nvArgs = stopReaderWrap("nvidia/mistralai/mistral-large-4-1t-a52b")(["priority", "read", "/s/a.jsonl"]);
		expect(nvArgs).toContain("nvidia_nim");
		expect(nvArgs).toContain("https://integrate.api.nvidia.com/v1");
		expect(nvArgs).toContain("NVIDIA_API_KEY");
		expect(() => stopReaderWrap("nosuchprovider/m")).toThrow(/nosuchprovider/);
	});

	it("priority-board.ts has no hardcoded KEY_PROVIDERS map and keeps zero relative imports", () => {
		const text = readFileSync(BOARD_EXTENSION_FILE, "utf8");
		expect(text).not.toMatch(/\bKEY_PROVIDERS\b/);
		expect(text).not.toMatch(/OPENROUTER_API_KEY\s*:\s*["']openrouter["']/);

		const importSpecifiers = [...text.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']([^"']*)["']/g)].map(
			(match) => match[1] ?? "",
		);
		expect(importSpecifiers.filter((spec) => spec.startsWith("."))).toEqual([]);
	});

	it("priority-board.ts accepts both structured JSON fd-3 lines and legacy KEY=VALUE lines", async () => {
		const CHILD = `
const fs = require("node:fs");
const [url] = process.argv.slice(1);
(async () => {
  const calls = [];
  const { default: extension } = await import(url);
  await extension({
    events: { on() {} },
    registerTool() {},
    on() {},
    registerProvider: (...args) => calls.push(args),
  });
  let openAfter = false;
  try { fs.fstatSync(3); openAfter = true; } catch {}
  console.log(JSON.stringify({ registered: calls, openAfter, marker: process.env.PRIORITY_KEY_FD ?? null }));
  process.exit(0);
})();
`;
		const runBoardWithPipe = async (pipeText: string) => {
			const args = [process.execPath, "--inspect-port=0", "-e", CHILD, pathToFileURL(BOARD_EXTENSION_FILE).href];
			const { stdout } = await execFileAsync(
				"bash",
				["-c", 'exec "$@" 3< <(printf \'%s\' "$PIPE_TEXT")', "bash", ...args],
				{ env: { PATH: process.env.PATH ?? "", PIPE_TEXT: pipeText, PRIORITY_KEY_FD: "3" }, timeout: 20_000 },
			);
			return JSON.parse(stdout.trim().split("\n").at(-1) as string) as {
				registered: [string, { apiKey: string }][];
				openAfter: boolean;
				marker: string | null;
			};
		};
		const sorted = (calls: [string, { apiKey: string }][]) => [...calls].sort((a, b) => a[0].localeCompare(b[0]));

		const jsonPipe = [
			JSON.stringify({ kind: "api_key", provider: "openrouter", key: "or-json-123" }),
			JSON.stringify({ kind: "api_key", provider: "nvidia", key: "!nv$json-456" }),
			"",
		].join("\n");
		const jsonResult = await runBoardWithPipe(jsonPipe);
		expect(sorted(jsonResult.registered)).toEqual([
			["nvidia", { apiKey: "$!nv$$json-456" }],
			["openrouter", { apiKey: "or-json-123" }],
		]);
		expect(jsonResult.openAfter).toBe(false);
		expect(jsonResult.marker).toBeNull();

		const legacyPipe = "OPENROUTER_API_KEY=or-leg-123\nNVIDIA_API_KEY=nv-leg-456\nOLLAMA_API_KEY=ol-leg-789\n";
		const legacyResult = await runBoardWithPipe(legacyPipe);
		expect(sorted(legacyResult.registered)).toEqual([
			["nvidia", { apiKey: "nv-leg-456" }],
			["ollama", { apiKey: "ol-leg-789" }],
			["openrouter", { apiKey: "or-leg-123" }],
		]);
	});
});

describe("secret_redaction.ts DEFAULT_KEY_NAMES derives from provider_registry", () => {
	it("includes NVIDIA_API_KEY, existing keys, and new provider token env vars", async () => {
		const text = readHostFile("secret_sharing/secret_redaction.ts");
		expect(text).toMatch(/provider_registry/);

		const reg = await loadRegistry();
		expect(typeof reg.allRedactedKeyEnvVars).toBe("function");
		const registryRedacted = reg.allRedactedKeyEnvVars!();

		expect(DEFAULT_KEY_NAMES).toEqual(
			expect.arrayContaining([
				"OPENROUTER_API_KEY",
				"NVIDIA_API_KEY",
				"OLLAMA_API_KEY",
				"TELEGRAM_BOT_TOKEN",
				"WEB_PAGE_TOKEN",
				"CLAUDE_CODE_OAUTH_TOKEN",
				"AWS_BEARER_TOKEN_BEDROCK",
				"AWS_SECRET_ACCESS_KEY",
				"AWS_SESSION_TOKEN",
				...registryRedacted,
			]),
		);

		const env = {
			NVIDIA_API_KEY: "nv-secret-12345678",
			CLAUDE_CODE_OAUTH_TOKEN: "claude-oauth-12345678",
			AWS_BEARER_TOKEN_BEDROCK: "bedrock-bearer-12345678",
			AWS_SECRET_ACCESS_KEY: "aws-secret-12345678",
			AWS_SESSION_TOKEN: "aws-session-12345678",
		};
		const redactor = createRedactor({ env });
		for (const [name, value] of Object.entries(env)) {
			expect(redactor.redact(`val=${value}`), name).toBe("val=[secret]");
		}
	});
});

describe("lightning_studio/host.sh env exports", () => {
	it("exports OLLAMA_API_KEY alongside OPENROUTER_API_KEY, NVIDIA_API_KEY, and registry env vars from .env", async () => {
		const home = await mkdtemp(join(tmpdir(), "slice4-studio-host-"));
		tempDirs.push(home);

		const root = join(home, "priority-dev-vision");
		const src = join(root, "priority-dev");
		const bin = join(home, "bin");
		const logDir = join(home, "log");
		await mkdir(join(home, ".nvm"), { recursive: true });
		await mkdir(join(src, "hosts", "durable", "engineer_channels"), { recursive: true });
		await mkdir(bin, { recursive: true });
		await mkdir(logDir, { recursive: true });
		await writeFile(join(home, ".nvm", "nvm.sh"), "");
		await writeFile(
			join(bin, "node"),
			`#!/usr/bin/env bash\nenv > "${logDir}/env.txt"\nexit 0\n`,
		);
		await chmod(join(bin, "node"), 0o755);

		await writeFile(
			join(root, ".env"),
			[
				'OPENROUTER_API_KEY="or-sentinel-1234"',
				"NVIDIA_API_KEY='nv-sentinel-1234'",
				"export OLLAMA_API_KEY='ol-sentinel-1234'",
				"CLAUDE_CODE_OAUTH_TOKEN=claude-sentinel-1234",
				"AWS_BEARER_TOKEN_BEDROCK=bedrock-sentinel-1234",
				"",
			].join("\n"),
		);

		await execFileAsync("/bin/bash", [STUDIO_HOST_SH], {
			env: {
				HOME: home,
				PATH: `${bin}:/usr/bin:/bin`,
				PRIORITY_RESTART_PAUSE: "0",
			},
			timeout: 20_000,
		});

		const dumped = await readFile(join(logDir, "env.txt"), "utf8");
		const env = Object.fromEntries(
			dumped
				.split("\n")
				.filter((line) => line.includes("="))
				.map((line) => {
					const idx = line.indexOf("=");
					return [line.slice(0, idx), line.slice(idx + 1)];
				}),
		);
		expect(env.OPENROUTER_API_KEY).toBe("or-sentinel-1234");
		expect(env.NVIDIA_API_KEY).toBe("nv-sentinel-1234");
		expect(env.OLLAMA_API_KEY).toBe("ol-sentinel-1234");
		expect(env.CLAUDE_CODE_OAUTH_TOKEN).toBe("claude-sentinel-1234");
		expect(env.AWS_BEARER_TOKEN_BEDROCK).toBe("bedrock-sentinel-1234");
	});
});
