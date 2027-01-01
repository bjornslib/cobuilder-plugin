# Epic Technical Solution Design: H3, Anthropic 1P SDK, AWS Bedrock SSO, and portability

Feature: harness-profiles-and-providers
Epic ID: harness-profiles-and-providers/H3

## Scope and Intent

Epic H3 completes Layer B with the two Anthropic auth flows and validates the
entire four-provider matrix across Pi, OMP, and Claude Code parity:

- **`claude_sdk_token`** (Anthropic 1P Pro/Max via `pi-claude-subscription`
  `v0.2.5`): binds the `claude` CLI binary read-only in `bwrap` (from
  `claude-sdk.json` -> `pathToClaudeCodeExecutable`), creates a writable
  per-job `CLAUDE_CONFIG_DIR`, passes `CLAUDE_CODE_OAUTH_TOKEN` over fd 3 into
  `priority-board.ts` -> `ClaudeSdkProvider` `childEnv`, strips
  `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, and `CLAUDE_CODE_USE_BEDROCK`,
  keeps Pi's agent loop and in-process MCP server, and hides the OAuth token
  from agent bash subprocesses.
- **`aws_bedrock_sso_or_bearer`** (Anthropic 3P AWS Bedrock + AWS Profile SSO):
  supports both `AWS_BEARER_TOKEN_BEDROCK` (delivered via fd 3) and
  `AWS_PROFILE` + `AWS_REGION` (AWS SDK credential chain with optional
  per-provider `env` in `auth.json`). Adds host-side STS export, expiry
  detection (`~/.aws/sso/cache` and `ExpiredTokenException`), and headless
  device-code re-auth because Pi and OMP lack Claude Code's `awsAuthRefresh`.
- **Matrix validation & portability:** updates `host_config/model_check.ts`
  and `host_models.ts` for all four auth kinds and tests Pi, OMP, and Claude
  Code export parity.

## Files Touched

Durable paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `provider_registry/claude_sdk_auth.ts` (new) | Resolves `CLAUDE_CODE_OAUTH_TOKEN`, validates `claude` executable path, builds `bwrap` ro/rw mount specs | 7 |
| `secret_sharing/team_lead_launch.ts`, `team_lead_launch.sh` | Bind `claude` CLI ro, bind job `CLAUDE_CONFIG_DIR` rw, pipe `CLAUDE_CODE_OAUTH_TOKEN` or AWS secrets via fd 3 | 7, 8, 9 |
| `priority-dev/team_lead_extension/priority-board.ts` | Forward fd-3 `claude_sdk_token` into `ClaudeSdkProvider` `childEnv` without writing `process.env`, and register Bedrock runtime auth | 7, 8 |
| `provider_registry/bedrock_auth.ts` (new) | Handles `AWS_BEARER_TOKEN_BEDROCK` and `AWS_PROFILE` + `AWS_REGION` for orchestrator, stop reader, and lead launch | 8 |
| `conversation_host/orchestrator_model.ts`, `stop_delivery/stop_reader_launch.ts` | Wire `amazon-bedrock` (and `github-copilot`) into `realModels()` and `stopReaderWrap()` via registry | 8 |
| `provider_registry/aws_sso_auth.ts` (new) | Inspects `~/.aws/sso/cache`, detects expiry, runs headless OIDC device-code login, exports temporary STS credentials | 9 |
| `team_lead_oversight/oversight_host.ts` | Run host-side AWS SSO check before lead start, and open attention item if interactive device-code approval is required | 9 |
| `host_config/model_check.ts`, `model_settings/host_models.ts`, `coding_harness/pi/pi_harness.ts` | Validate models across all 4 auth kinds in `priority.yaml` and verify OMP/Claude Code auth/profile export parity | 10 |

## Types & Signatures

```ts
// provider_registry/claude_sdk_auth.ts
export type ClaudeSdkLaunchMounts = {
  roExecutablePath: string;   // from claude-sdk.json pathToClaudeCodeExecutable
  rwClaudeConfigDir: string;  // <jobsRoot>/<childId>/claude-config
};
export function resolveClaudeSdkLaunch(o: {
  claudeSdkConfigPath: string;
  jobDir: string;
  oauthToken: string;
}): { mounts: ClaudeSdkLaunchMounts; fd3Entry: Fd3Credential };

// provider_registry/bedrock_auth.ts
export type BedrockConfig =
  | { mode: "bearer"; bearerToken: string; region: string }
  | { mode: "profile"; profile: string; region: string; authEnv?: Record<string, string> };
export function resolveBedrockAuth(env: Record<string, string | undefined>, authJsonEnv?: Record<string, string>): BedrockConfig;

// provider_registry/aws_sso_auth.ts
export type SsoStatus =
  | { state: "valid"; expiresAt: number; sts: { accessKeyId: string; secretAccessKey: string; sessionToken: string } }
  | { state: "expired"; startUrl: string; region: string; reason: string };
export function checkAwsSsoStatus(o: { profile: string; cacheDir: string; ports: ProcessPort; now(): number }): Promise<SsoStatus>;
export function runAwsSsoDeviceFlow(o: { profile: string; ports: ProcessPort; onPrompt(info: { verificationUri: string; userCode: string }): void }): Promise<void>;
```

**Anthropic 1P sandbox isolation.** `team_lead_launch.sh` binds the `claude`
CLI binary read-only into `bwrap`, binds `<jobsRoot>/<childId>/claude-config`
read-write as `CLAUDE_CONFIG_DIR`, and clears `ANTHROPIC_API_KEY`,
`ANTHROPIC_AUTH_TOKEN`, and `CLAUDE_CODE_USE_BEDROCK`. `priority-board.ts`
reads `CLAUDE_CODE_OAUTH_TOKEN` from fd 3 directly into `ClaudeSdkProvider`
`childEnv` options (in memory only). Agent bash tools spawn with cleared env
so `env` prints neither `CLAUDE_CODE_OAUTH_TOKEN` nor `ANTHROPIC_API_KEY`.

**AWS SSO refresh path.** Before launching a Bedrock `AWS_PROFILE` team lead
or stop reader, `aws_sso_auth.ts` checks cached SSO token timestamps and STS
validity. If valid with >5 minutes remaining, it exports ephemeral STS
credentials onto fd 3 (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`,
`AWS_SESSION_TOKEN`, `AWS_REGION`). If expired, it invokes headless device-code
login (`aws sso login --use-device-code` or OIDC client) and surfaces the
verification URI and user code through the host prompt/attention channel.

## Slice Decomposition

1. **Slice 7:** `claude_sdk_token` (`pi-claude-subscription`) end-to-end:
   read-only `claude` CLI bind, per-job `CLAUDE_CONFIG_DIR`, fd-3
   `CLAUDE_CODE_OAUTH_TOKEN` into `ClaudeSdkProvider` `childEnv`, conflicting
   key stripping, and bash subprocess isolation.
2. **Slice 8:** `aws_bedrock_sso_or_bearer`: `AWS_BEARER_TOKEN_BEDROCK` via
   fd 3 and `AWS_PROFILE` + `AWS_REGION` across orchestrator, stop reader,
   and sandboxed team lead with AWS secret redaction.
3. **Slice 9:** Host-side AWS SSO expiry detection, headless device-code
   re-auth, and ephemeral STS export via fd 3 without storing
   `~/.aws/sso/cache` in the profile.
4. **Slice 10:** Four-provider `checkModel` & `priority.yaml` support plus
   cross-harness parity suite covering Pi, OMP, and Claude Code profile and
   auth exports.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 7 | `provider_registry/claude_sdk_auth.test.ts`, `secret_sharing/team_lead_launch_claude_sdk.test.ts` | `bwrap` ro-binds `claude` executable and rw-binds job `CLAUDE_CONFIG_DIR`, strips `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, and `CLAUDE_CODE_USE_BEDROCK`, and `CLAUDE_CODE_OAUTH_TOKEN` reaches `ClaudeSdkProvider` `childEnv` while invisible in bash subprocess `env` |
| 8 | `provider_registry/bedrock_auth.test.ts`, `stop_delivery/stop_reader_launch_bedrock.test.ts` | Bearer token and profile modes both authenticate, and `AWS_BEARER_TOKEN_BEDROCK`, `AWS_SECRET_ACCESS_KEY`, and `AWS_SESSION_TOKEN` are redacted |
| 9 | `provider_registry/aws_sso_auth.test.ts` | Expired `~/.aws/sso/cache` triggers headless device-code prompt, fresh STS credentials export to fd 3, and zero cache files enter profile template |
| 10 | `host_config/model_check_four_providers.test.ts`, `harness_profiles/cross_harness_parity.test.ts` | `checkModel` validates all 4 providers, Pi, OMP, and Claude Code adapters produce valid auth/profile outputs, and `no_harness_facts.test.ts` passes |

## Risks & Open Questions

- If a team lead runs longer than the maximum STS session duration (typically
  1–12 hours), mid-turn `ExpiredTokenException` must trigger `provider_recovery`
  or re-launch with refreshed STS credentials from the host.
- `pi-claude-subscription` `v0.2.5` relies on the installed `claude` CLI binary
  version matching `@anthropic-ai/claude-agent-sdk`. `profile_validator.ts`
  should verify `pathToClaudeCodeExecutable` exists at hydration or launch time.
