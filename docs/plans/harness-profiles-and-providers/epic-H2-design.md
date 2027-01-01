# Epic Technical Solution Design: H2, unified provider registry and API/OAuth auth

Feature: harness-profiles-and-providers
Epic ID: harness-profiles-and-providers/H2

## Scope and Intent

Epic H2 replaces all hardcoded three-provider (`openrouter`, `nvidia`,
`ollama`) branches across five files with one `provider_registry/` module and
fixes the two known key-list omissions (`host.sh:36` missing `OLLAMA_API_KEY`
and `secret_redaction.ts:13` missing `NVIDIA_API_KEY`).

It then implements the first two Layer B auth kinds end-to-end:
- **`api_key`** (OpenRouter, plus existing NVIDIA and Ollama): resolves env
  vars, `auth.json` `!command`, or fd 3 pipe in `bwrap`, and supplies the
  Claude Code OpenRouter env mapping (`ANTHROPIC_BASE_URL`,
  `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_API_KEY=""`).
- **`oauth_json`** (GitHub Copilot): headless OAuth 2.0 device flow (including
  GHES `enterpriseUrl`), persisted and auto-refreshed in gitignored host
  `auth.json`, wired to the `pi-ai` native Copilot provider for the
  orchestrator, and injected via fd 3 into `bwrap` without exposing tokens to
  agent bash subprocesses.

## Files Touched

Durable paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `provider_registry/provider_registry.ts` (new) | Central registry for `AuthKind`, `ProviderId`, env vars, redaction keys, `pi-ai` builders, and stop-reader bindings | 4 |
| `conversation_host/orchestrator_model.ts` | Replace `if/else` 3-provider switch in `realModels()` with registry lookup | 4 |
| `model_settings/host_models.ts` | Replace `(OPENROUTER\|NVIDIA\|OLLAMA)_API_KEY` regex in `machineModelKeys()` with registry-derived regex | 4 |
| `secret_sharing/team_lead_launch.sh`, `team_lead_launch.ts` | Replace hardcoded 3-key case/unset list with registry key set and structured fd-3 payload | 4, 5, 6 |
| `priority-dev/team_lead_extension/priority-board.ts` | Replace `KEY_PROVIDERS` map with fd-3 credential parser supporting API keys and sealed `oauth_json` | 4, 5, 6 |
| `stop_delivery/stop_reader_launch.ts` | Replace `READER_PROVIDERS` map with registry stop-reader metadata | 4 |
| `priority-dev/tools/machines/lightning_studio/host.sh` | Fix line 36 to export `OLLAMA_API_KEY` and all registry API/token env vars | 4 |
| `secret_sharing/secret_redaction.ts` | Fix line 13 so `DEFAULT_KEY_NAMES` derives from `provider_registry` (includes `NVIDIA_API_KEY` and new provider tokens) | 4, 6 |
| `provider_registry/api_key_auth.ts` (new) | Resolves env var, `auth.json` `!command`, fd-3 pipe, and Claude Code OpenRouter env mapping | 5 |
| `provider_registry/auth_store.ts`, `copilot_oauth.ts` (new) | Mode-600 `auth.json` store, headless OAuth 2.0 device flow + GHES `enterpriseUrl` + token refresh, fd-3 sealed Copilot injection | 6 |

## Types & Signatures

```ts
// provider_registry/provider_registry.ts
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

export type ProviderDefinition = {
  id: ProviderId;
  authKind: AuthKind;
  keyEnvVars: readonly string[];
  redactedEnvVars: readonly string[];
  stopReader?: { llmProvider: string; baseUrl: string; keyVar: string };
  buildPiAiProvider(modelIds: string[], resolved?: ResolvedAuth): Provider;
};

export function getProvider(id: string): ProviderDefinition | undefined;
export function allRegistryKeyEnvVars(): string[];
export function allRedactedKeyEnvVars(): string[];

// provider_registry/api_key_auth.ts
export function claudeCodeOpenRouterEnv(apiKey: string): {
  ANTHROPIC_BASE_URL: "https://openrouter.ai/api";
  ANTHROPIC_AUTH_TOKEN: string;
  ANTHROPIC_API_KEY: "";
};

// provider_registry/copilot_oauth.ts
export type CopilotCredential = {
  type: "oauth";
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  enterpriseUrl?: string;
};
export function startCopilotDeviceFlow(o: { fetch: typeof fetch; enterpriseUrl?: string }): Promise<{
  userCode: string;
  verificationUri: string;
  poll(): Promise<CopilotCredential>;
}>;
export function refreshCopilotIfNeeded(authFile: string, o: { fetch: typeof fetch; now(): number }): Promise<CopilotCredential>;
```

**Fd-3 protocol compatibility.** `team_lead_launch.sh` accepts structured
JSON credential lines alongside legacy `KEY=VALUE` lines on fd 3
(`PRIORITY_KEY_FD=3`). `priority-board.ts` reads fd 3 once, closes fd 3 before
any user turn starts, and registers credentials via `pi.registerProvider(...)`
in memory so agent bash subprocesses never inherit secret env vars.

**`auth.json` `!command` resolution.** For `api_key` providers, if host
`auth.json` configures an `!command` key entry, the host resolves it outside
`bwrap` and pipes only the resolved key value on fd 3, never exposing the
password manager command or env to the sandbox.

## Slice Decomposition

1. **Slice 4:** Introduce `provider_registry.ts`, migrate all five hardcoded
   files (`orchestrator_model.ts`, `host_models.ts`, `team_lead_launch.sh`,
   `priority-board.ts`, `stop_reader_launch.ts`), fix `host.sh:36`
   (`OLLAMA_API_KEY`) and `secret_redaction.ts:13` (`NVIDIA_API_KEY`), and keep
   existing OpenRouter, NVIDIA, and Ollama tests green.
2. **Slice 5:** Complete `api_key` cross-harness resolution for OpenRouter
   (`!command`, env var, fd-3 pipe) and Claude Code env mapping
   (`ANTHROPIC_BASE_URL=https://openrouter.ai/api`, `ANTHROPIC_AUTH_TOKEN`,
   `ANTHROPIC_API_KEY=""`).
3. **Slice 6:** Implement `oauth_json` for GitHub Copilot (headless device
   flow, GHES `enterpriseUrl`, mode-600 `auth.json` storage & refresh, `pi-ai`
   native orchestrator wiring, and fd-3 injection into `bwrap` with token
   redaction).

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 4 | `provider_registry/provider_registry.test.ts`, `secret_sharing/secret_redaction.test.ts`, `model_settings/host_models.test.ts`, `stop_delivery/stop_reader_launch.test.ts`, `priority-dev/tests/tools/test_studio_host.py` | Zero hardcoded 3-provider lists remain outside registry, `host.sh` exports `OLLAMA_API_KEY`, and `DEFAULT_KEY_NAMES` includes `NVIDIA_API_KEY` |
| 5 | `provider_registry/api_key_auth.test.ts`, `secret_sharing/team_lead_launch_fd3.test.ts` | `!command` resolves on host, OpenRouter key arrives over fd 3 without appearing in bash `env`, and Claude Code adapter produces exact 3 OpenRouter env vars |
| 6 | `provider_registry/copilot_oauth.test.ts`, `conversation_host/orchestrator_copilot.test.ts` | Mock device flow handles standard GitHub and GHES `enterpriseUrl`, expired token auto-refreshes, `auth.json` stays mode 600, and fd-3 Copilot token is absent from child bash env and redacted |

## Risks & Open Questions

- If `@earendil-works/pi-ai` 1.8.0's built-in Copilot provider signature
  differs for GHES enterprise hosts, `copilot_oauth.ts` wraps base URL
  overrides inside `provider_registry`.
- Host `auth.json` writes must use atomic temp-file + `rename` with mode `0600`
  to survive concurrent token refreshes.
