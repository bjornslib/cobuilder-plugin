## Problem

Pi harness packages, extensions, and plugins are stored as mutable state on each
machine with no lockfile or manifest. At the same time, five files in the
durable host hardcode `openrouter`, `nvidia`, and `ollama`:

- `priority-dev/hosts/durable/conversation_host/orchestrator_model.ts`
- `priority-dev/hosts/durable/model_settings/host_models.ts`
- `priority-dev/hosts/durable/secret_sharing/team_lead_launch.sh`
- `priority-dev/team_lead_extension/priority-board.ts`
- `priority-dev/hosts/durable/stop_delivery/stop_reader_launch.ts`

Two drift bugs exist today: `host.sh:36` omits `OLLAMA_API_KEY`, and
`secret_redaction.ts:13` omits `NVIDIA_API_KEY` from `DEFAULT_KEY_NAMES`.
Engineers also cannot authenticate GitHub Copilot, Anthropic 1P Pro/Max via
`pi-claude-subscription`, or Anthropic 3P via AWS Bedrock and SSO.

## Why this approach

Layer A keeps a zero-secret profile template in git (`settings.json`,
`models.json` with `$VAR` refs, `claude-plugins.json`, `claude-sdk.json`,
`mcp.json`, extensions, skills, prompts, agents, themes, and
`npm/package-lock.json`) and hydrates it cleanly with `npm ci` and
`pi update --extensions`. Secret files (`auth.json`, `sessions/`, `*.local.json`,
`.credentials.json`, `~/.aws/sso/cache`) stay gitignored.

Layer B consolidates all provider definitions into `provider_registry/` across
four auth kinds (`api_key`, `oauth_json`, `claude_sdk_token`,
`aws_bedrock_sso_or_bearer`), routes sandbox credentials over fd 3, and adds
host-side AWS SSO expiry detection and device-code re-auth.

## Epics

1. `H1` (`saved-reproducible-harness-profile`): zero-secret profile validation,
   deterministic hydration, and adapter boundaries for Pi, OMP, and Claude Code.
2. `H2` (`unified-provider-registry-and-api-oauth-auth`): single provider
   registry fixing all five hardcoded files and two key-list gaps, plus
   OpenRouter and GitHub Copilot device OAuth.
3. `H3` (`anthropic-sdk-bedrock-sso-and-portability`): Anthropic 1P via
   `pi-claude-subscription`, AWS Bedrock bearer/SSO auth with host device-code
   refresh, `host_config` validation, and cross-harness parity.

## Needs first

No blocker outside this worktree. Build relies on existing `bwrap` fd-3 launch
and `coding_harness/` boundary tests from `openrig-borrowings`.

## Alternatives considered

See `intent.json` and `ADR-0068`.

## Out of scope

- Full OMP or Claude Code RPC process supervision beyond profile and auth
  adapter parity.
- New web UI tabs or Settings page redesign.
- Storing raw tokens inside `priority.yaml` or tracked profile templates.

## How this was tested

Design grounded by reading all five provider files, `host.sh`, `on_start.sh`,
`deploy.sh`, `secret_redaction.ts`, `coding_harness/`, and `host_config/`. No
application code ran for this design draft.

## Where to focus

Whether any secret or token can leak into git, logs, or sandboxed bash
subprocesses. Whether all provider lists collapse cleanly into
`provider_registry/`. Whether `pi-claude-subscription` preserves Pi's agent loop
and MCP tools without exposing `CLAUDE_CODE_OAUTH_TOKEN`.
