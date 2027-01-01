# Architecture: harness-profiles-and-providers

Grounded in `ADR-0068`, `ADR-0058`, `ADR-0060`, `ADR-0062`, and the live
`openrig-borrowings` codebase. All host paths start at
`priority-dev/hosts/durable/` unless stated otherwise.

## The base

The design builds on these existing modules in `openrig-borrowings`:

| Existing module | Role today | Gap addressed here |
|---|---|---|
| `conversation_host/orchestrator_model.ts` | Builds `pi-ai` `Models` via `realModels()` | Hardcodes `nvidia`, `openrouter`, `ollama` |
| `model_settings/host_models.ts` | Resolves `PRIORITY_*_MODEL` and `machineModelKeys()` | Hardcodes `(OPENROUTER\|NVIDIA\|OLLAMA)_API_KEY` |
| `secret_sharing/team_lead_launch.sh` | Pipes keys over fd 3 into `bwrap` | Hardcodes `OPENROUTER_API_KEY\|NVIDIA_API_KEY\|OLLAMA_API_KEY` |
| `priority-dev/team_lead_extension/priority-board.ts` | Reads `PRIORITY_KEY_FD=3` and calls `pi.registerProvider` | Hardcodes `KEY_PROVIDERS` map for 3 keys |
| `stop_delivery/stop_reader_launch.ts` | Wraps `priority read` via `READER_PROVIDERS` | Hardcodes 3 providers and env var names |
| `priority-dev/tools/machines/lightning_studio/host.sh` | Exports `.env` keys before `web_page_host.ts` | Line 36 omits `OLLAMA_API_KEY` |
| `secret_sharing/secret_redaction.ts` | Redacts `DEFAULT_KEY_NAMES` and vault secrets | Line 13 omits `NVIDIA_API_KEY` |
| `coding_harness/coding_harness.ts` & `pi/` | Isolates Pi argv, RPC, and session parsing | Needs profile layout boundary and 4-provider model checks |
| `priority-dev/tools/machines/lightning_studio/on_start.sh` | Installs `team-lead-agent/npm` with `npm ci` | Needs deterministic profile validation and extension/plugin hydration |

## Layer A: saved reproducible harness profile

Version-controlled profile directory (`priority-dev/harness_profiles/pi/`
synced or mounted as the `PI_CODING_AGENT_DIR` template) contains zero secrets:

- `settings.json`: version-pinned `packages` including `pi-claude-subscription`
  (`v0.2.5`) and `pi-claude-marketplace` (`v0.24.0`).
- `models.json`: model definitions using `$VAR` environment or runtime references
  only, never inline API keys.
- `claude-plugins.json`: declarative `autoapply: true` manifest installing
  Claude Code marketplaces and plugins (`cobuilder-plugin`) into Pi.
- `claude-sdk.json`: configures `pathToClaudeCodeExecutable` for
  `pi-claude-subscription`.
- `mcp.json`: declarative MCP server config (`pi-mcp-adapter`).
- `extensions/`, `skills/`, `prompts/`, `agents/`, `themes/`.
- `npm/package.json` and `npm/package-lock.json`.

Hydration runs `npm ci --omit=peer --legacy-peer-deps` and
`pi update --extensions`, and marketplace reconciliation applies
`claude-plugins.json`. Runtime secret and state files stay gitignored and
blocked by `harness_profiles/profile_validator.ts`: `auth.json`, `sessions/`,
`*.local.json`, `.credentials.json`, and `~/.aws/sso/cache`.

### Harness profile adapter boundary

`HarnessProfileAdapter` in `harness_profiles/` (wired through
`coding_harness/`) isolates Pi layout details from future targets:

- **Pi (active):** `PI_CODING_AGENT_DIR`, `settings.json`, `models.json`,
  `claude-plugins.json`, `claude-sdk.json`, `mcp.json`, `npm/package-lock.json`.
- **OMP (boundary ready):** `~/.omp/agent/config.yml`, `models.yml`, `agent.db`
  (gitignored), and `.omp-plugin/marketplace.json`.
- **Claude Code (boundary ready):** `~/.claude/settings.json`,
  `CLAUDE_CONFIG_DIR`, `extraKnownMarketplaces`, and `enabledPlugins`.

`coding_harness/no_harness_facts.test.ts` stays green because Pi filenames and
flags remain confined inside `coding_harness/pi/` and `harness_profiles/pi/`.

## Layer B: unified four-provider registry

`provider_registry/provider_registry.ts` is the single source of truth for
providers, auth kinds, env variables, redaction keys, `pi-ai` adapters, and
stop-reader bindings.

| Provider | Auth kind | Host / Sandbox Secret Delivery | Cross-Harness Mapping |
|---|---|---|---|
| `openrouter` (+ legacy `nvidia`, `ollama`) | `api_key` | Env var, `auth.json` `!command`, or fd 3 pipe into `priority-board.ts` | Claude Code: `ANTHROPIC_BASE_URL=https://openrouter.ai/api`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_API_KEY=""` |
| `github-copilot` | `oauth_json` | Host `/login` headless OAuth 2.0 device flow (with GHES `enterpriseUrl`), auto-refreshed `auth.json`, `pi-ai` native orchestrator, fd 3 sealed auth payload into `bwrap` | OMP & Claude Code credential/env descriptors |
| `anthropic-subscription` | `claude_sdk_token` | `pi-claude-subscription` + ro-bind `claude` CLI binary (`claude-sdk.json`) + writable per-job `CLAUDE_CONFIG_DIR` + `CLAUDE_CODE_OAUTH_TOKEN` via fd 3 into `ClaudeSdkProvider` `childEnv` | Strips `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_USE_BEDROCK`, and never reads Pi `auth.json` |
| `amazon-bedrock` | `aws_bedrock_sso_or_bearer` | `AWS_BEARER_TOKEN_BEDROCK` via fd 3, OR `AWS_PROFILE` + `AWS_REGION` with host-side STS export, expiry check, and headless OIDC device-code re-auth | `AWS_BEARER_TOKEN_BEDROCK` / `AWS_ACCESS_KEY_ID` + `AWS_SECRET_ACCESS_KEY` + `AWS_SESSION_TOKEN` |

## Security invariants

1. **Zero-secret profile:** `profile_validator.ts` fails if any tracked profile
   directory contains `auth.json`, `.credentials.json`, `*.local.json`,
   `sessions/`, AWS SSO cache files, or non-`$VAR` credential literals.
2. **No secret in agent bash env:** `team_lead_launch.sh` clears provider keys
   from exported process env in modes 0 and 1 and streams them over fd 3.
   `priority-board.ts` reads fd 3 once, closes fd 3, and passes secrets only to
   in-memory `pi.registerProvider` or `ClaudeSdkProvider` `childEnv` — never
   writing `process.env`.
3. **Complete redaction:** `secret_redaction.ts` derives `DEFAULT_KEY_NAMES`
   from `provider_registry` so `OPENROUTER_API_KEY`, `NVIDIA_API_KEY`,
   `OLLAMA_API_KEY`, `GITHUB_COPILOT_TOKEN` / OAuth tokens,
   `CLAUDE_CODE_OAUTH_TOKEN`, `AWS_BEARER_TOKEN_BEDROCK`,
   `AWS_SECRET_ACCESS_KEY`, and `AWS_SESSION_TOKEN` are redacted from all
   transcripts, logs, and orchestrator messages.
4. **Boundary hygiene:** `docs/architecture/contexts/cobuilder-priority/boundary.yaml`
   adds `provider_registry/` and `harness_profiles/` with no new cross-host
   edges into `hosts/pi/` or `hosts/claude-code/`.
