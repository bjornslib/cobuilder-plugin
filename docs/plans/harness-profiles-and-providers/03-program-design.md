# Program Design: harness-profiles-and-providers

All durable host paths start at `priority-dev/hosts/durable/` unless prefixed
with `priority-dev/`. Each epic design (`epic-H1-design.md`, `epic-H2-design.md`,
`epic-H3-design.md`) holds full signatures and slice details.

## Files

| Epic | New | Main changes | Slices |
|---|---|---|---|
| H1 | `harness_profiles/` (`profile_manifest.ts`, `profile_validator.ts`, `profile_hydrate.ts`, `profile_adapter.ts`, `pi_profile_adapter.ts`, `omp_profile_adapter.ts`, `claude_code_profile_adapter.ts`), `priority-dev/harness_profiles/pi/` | `coding_harness/coding_harness.ts`, `coding_harness/pi/pi_harness.ts`, `team_lead_sandbox/`, `priority-dev/tools/machines/lightning_studio/on_start.sh`, `deploy.sh`, `.gitignore` | 1 to 3 |
| H2 | `provider_registry/` (`provider_registry.ts`, `api_key_auth.ts`, `copilot_oauth.ts`, `auth_store.ts`) | `conversation_host/orchestrator_model.ts`, `model_settings/host_models.ts`, `secret_sharing/team_lead_launch.sh`, `secret_sharing/team_lead_launch.ts`, `secret_sharing/secret_redaction.ts`, `priority-dev/team_lead_extension/priority-board.ts`, `stop_delivery/stop_reader_launch.ts`, `priority-dev/tools/machines/lightning_studio/host.sh` | 4 to 6 |
| H3 | `provider_registry/` (`claude_sdk_auth.ts`, `bedrock_auth.ts`, `aws_sso_auth.ts`) | `team_lead_launch.sh`, `team_lead_launch.ts`, `priority-board.ts`, `orchestrator_model.ts`, `stop_reader_launch.ts`, `host_config/model_check.ts`, `team_lead_oversight/oversight_host.ts`, `coding_harness/pi/pi_harness.ts` | 7 to 10 |

## Shared types & signatures

```ts
// provider_registry/provider_registry.ts (H2; extended in H3)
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

export type Fd3Credential =
  | { kind: "api_key"; provider: ProviderId; key: string }
  | { kind: "oauth_json"; provider: "github-copilot"; token: string; refreshToken?: string; expiresAt?: number; enterpriseUrl?: string }
  | { kind: "claude_sdk_token"; provider: "anthropic-subscription"; oauthToken: string; claudeConfigDir: string; executablePath: string }
  | { kind: "aws_bedrock"; provider: "amazon-bedrock"; mode: "bearer"; bearerToken: string; region: string }
  | { kind: "aws_bedrock"; provider: "amazon-bedrock"; mode: "sts"; accessKeyId: string; secretAccessKey: string; sessionToken: string; region: string; expiresAt: number };

export type ProviderSpec = {
  id: ProviderId;
  authKind: AuthKind;
  envVars: readonly string[];
  redactedEnvVars: readonly string[];
  stopReader?: { llmProvider: string; baseUrl: string };
  claudeCodeEnv?(resolved: Record<string, string>): Record<string, string>;
};

// harness_profiles/profile_adapter.ts (H1)
export type HarnessKind = "pi" | "omp" | "claude-code";

export type ProfileLayout = {
  harness: HarnessKind;
  agentDirVariable: string;
  configFiles: readonly string[];
  ignoredGlobs: readonly string[];
};

export interface HarnessProfileAdapter {
  readonly harness: HarnessKind;
  layout(): ProfileLayout;
  validate(profileDir: string): Promise<{ ok: boolean; errors: string[] }>;
  hydrate?(profileDir: string, options: { offline?: boolean }): Promise<void>;
  exportConfig(input: { models: Record<string, string> }): Record<string, string>;
}
```

## Call stack

```
profile hydration (on_start.sh / bootstrap)
  -> profile_validator.validate(profileDir)   // fails on auth.json, .credentials.json, sso cache, literal secrets
  -> npm ci --omit=peer --legacy-peer-deps
  -> pi update --extensions
  -> pi-claude-marketplace autoapply (claude-plugins.json)

team lead launch
  -> provider_registry.resolveForModel(model)
  -> auth_store / aws_sso_auth (if oauth_json or aws_profile SSO)
  -> team_lead_launch.ts (bwrap ro/rw mounts for claude CLI & CLAUDE_CONFIG_DIR)
  -> team_lead_launch.sh -> fd 3 JSON lines (PRIORITY_KEY_FD=3)
  -> priority-board.ts -> reads fd 3 once, closes fd 3, registers provider / ClaudeSdkProvider childEnv

checkModel (host_config/model_check.ts)
  -> provider_registry.resolveForModel(model)
  -> verifies required auth material on host / team-lead machine + harness model list
```

## Test plan

Command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`.
Additional tool script tests: `cd priority-dev && uv run pytest tests/tools -q`.

| Slices | Proof | Platform |
|---|---|---|
| 1 to 3 | Profile validator unit tests, hydration script dry-run tests, OMP/Claude Code descriptor tests, `no_harness_facts.test.ts` | Any |
| 4 to 6 | Registry parity tests across all 5 legacy files + `host.sh` + `secret_redaction.ts`, fd-3 pipe mock tests, mock GitHub Copilot OAuth device-flow tests | Any (Linux `bwrap` for sandbox env assertion) |
| 7 to 10 | `pi-claude-subscription` childEnv & binary mount tests, AWS Bedrock bearer + fake OIDC/STS expiry/refresh tests, 4-provider `checkModel` & cross-harness parity tests | Any (Linux `bwrap` for sandbox env assertion) |

## Least confident decisions

1. **Structured fd-3 payload compatibility:** `priority-board.ts` previously
   read `KEY=VALUE` lines on fd 3. Supporting JSON or tagged `KEY=VALUE` lines
   cleanly keeps backward compatibility with existing tests while carrying
   structured OAuth and STS payloads.
2. **Per-provider extension scoping for `pi-claude-subscription`:** Keeping
   `pi-claude-subscription` installed in the shared profile while ensuring its
   env stripping (`ANTHROPIC_API_KEY`, `CLAUDE_CODE_USE_BEDROCK`) never breaks
   Bedrock or OpenRouter leads needs explicit verification in Slice 7.
3. **Host-side AWS SSO expiry threshold:** Refreshing STS credentials with a
   5-minute buffer assumes individual tool turns handle or retry mid-run expiry
   via `provider_recovery`.
