---
title: "ADR-0068: saved harness profiles and unified multi-provider auth"
status: active
type: architecture
last_verified: 2027-01-01
owner: bjoerns
id: ADR-0068
name: "Saved harness profiles and unified multi-provider auth"
state: tentative
groups: [priority-dev, configuration, packaging]
approved_by: ""
problem: "The Pi harness setup lives as unpinned local state, and five host files hardcode openrouter, nvidia, and ollama."
decision: "Keep a zero-secret harness profile template in version control, and route OpenRouter, GitHub Copilot, Anthropic 1P, and AWS Bedrock through one provider registry."
alternatives:
  - option: "Commit the full ~/.pi/agent folder including auth.json and sessions."
    rejected_because: "Tokens and session transcripts leak into git history and fail across machines."
  - option: "Add Copilot, Anthropic 1P, and Bedrock as more if/else branches across the five files."
    rejected_because: "Provider logic stays duplicated, and host.sh or secret_redaction.ts drifts again."
  - option: "Expose ANTHROPIC_API_KEY or AWS secrets directly in the sandbox environment."
    rejected_because: "Any bash call inside a team lead sandbox could print or exfiltrate the keys."
  - option: "Build full OMP and Claude Code team lead routes before Pi is unified."
    rejected_because: "Pi is the active RPC route today. Build the adapter boundary now and wire Pi first."
forces:
  - "Five host files hardcode openrouter, nvidia, and ollama, while host.sh and secret_redaction.ts already drifted on key lists."
  - "pi-claude-subscription v0.2.5 strips API keys and reads CLAUDE_CODE_OAUTH_TOKEN and CLAUDE_CONFIG_DIR."
  - "pi-claude-marketplace v0.24.0 manages plugins declaratively from claude-plugins.json."
  - "Pi and OMP lack Claude Code's built-in awsAuthRefresh hook for expired AWS SSO sessions."
related_decisions:
  - { type: extends, target: ADR-0058 }
  - { type: extends, target: ADR-0060 }
  - { type: is-related-to, target: ADR-0062 }
related_concerns: []
history:
  - { state: tentative, date: 2027-01-01, note: "Proposed program architecture for harness-profiles-and-providers covering Layer A profiles and Layer B four-provider auth." }
maps_to:
  context: cobuilder-priority
  modules: [priority-dev/hosts/durable/provider_registry, priority-dev/hosts/durable/harness_profiles, priority-dev/hosts/durable/coding_harness, priority-dev/hosts/durable/model_settings, priority-dev/hosts/durable/secret_sharing, priority-dev/hosts/durable/stop_delivery, priority-dev/team_lead_extension, priority-dev/tools/machines/lightning_studio]
  rule: "No secret file or token enters the saved profile directory, and no module outside provider_registry hardcodes provider names or key variables."
delivers:
  capability: "Reproducible zero-secret harness profiles and four-provider authentication across OpenRouter, GitHub Copilot, Anthropic 1P, and AWS Bedrock."
  benefit: "Hosts and studios hydrate identical extensions and plugins, and engineers switch among four providers without leaking secrets."
  beneficiary: [developer, operator]
related:
  - "docs/architecture/designs/harness-profiles-and-providers/goal.json"
  - "docs/plans/harness-profiles-and-providers/02-architecture.md"
  - "docs/plans/harness-profiles-and-providers/04-slices.md"
---

# ADR-0068: saved harness profiles and unified multi-provider auth

## Context

The studio and local hosts run Pi team leads from a hand-maintained agent
template directory. Packages, extensions, skills, and plugins drift between
machines because no lockfile and manifest govern the template.

At the same time, provider support is hardcoded to `openrouter`, `nvidia`, and
`ollama` across five files:

- `priority-dev/hosts/durable/conversation_host/orchestrator_model.ts`
- `priority-dev/hosts/durable/model_settings/host_models.ts`
- `priority-dev/hosts/durable/secret_sharing/team_lead_launch.sh`
- `priority-dev/team_lead_extension/priority-board.ts`
- `priority-dev/hosts/durable/stop_delivery/stop_reader_launch.ts`

Two drift bugs already exist. `priority-dev/tools/machines/lightning_studio/host.sh`
line 36 omits `OLLAMA_API_KEY`, and `priority-dev/hosts/durable/secret_sharing/secret_redaction.ts`
line 13 omits `NVIDIA_API_KEY` from `DEFAULT_KEY_NAMES`.

Local Pi already uses `pi-claude-subscription` (`v0.2.5`,
`jkeskikangas/pi-claude-subscription`) for Anthropic 1P Pro/Max access and
`pi-claude-marketplace` (`v0.24.0`) for declarative plugin installation.

## Decision

Split the design into Layer A (saved reproducible profiles) and Layer B (unified
four-provider authentication), built for Pi first with adapter boundaries for
OMP and Claude Code.

**Layer A: saved reproducible harness profile.**

A version-controlled template directory holds only non-secret configuration:
`settings.json` (version-pinned `packages`), `models.json` (`$VAR` references
only), `claude-plugins.json` (`autoapply: true`), `claude-sdk.json`
(`pathToClaudeCodeExecutable`), `mcp.json`, `extensions/`, `skills/`,
`prompts/`, `agents/`, `themes/`, and `npm/package-lock.json`.

A hydration step installs pinned packages with `npm ci`, updates extensions with
`pi update --extensions`, and reconciles plugins via `pi-claude-marketplace`.
`auth.json`, `sessions/`, `*.local.json`, `.credentials.json`, and
`~/.aws/sso/cache` stay gitignored and never enter the profile directory.

A profile adapter interface inside `coding_harness/` abstracts Pi layout rules
from future OMP (`~/.omp/agent/config.yml`, `models.yml`, `agent.db`,
`.omp-plugin/marketplace.json`) and Claude Code (`~/.claude/settings.json`,
`CLAUDE_CONFIG_DIR`, `extraKnownMarketplaces`, `enabledPlugins`) targets.

**Layer B: unified four-provider auth registry.**

One module, `provider_registry/`, replaces all five hardcoded provider lists and
fixes the `host.sh` and `secret_redaction.ts` key omissions. It defines four
auth kinds:

1. `api_key` (OpenRouter, plus existing NVIDIA and Ollama): resolves env vars,
   `auth.json` `!command`, or fd 3 key pipes inside `bwrap`. For Claude Code,
   maps to `ANTHROPIC_BASE_URL=https://openrouter.ai/api`,
   `ANTHROPIC_AUTH_TOKEN`, and `ANTHROPIC_API_KEY=""`.
2. `oauth_json` (GitHub Copilot): runs headless OAuth 2.0 device flow
   (including GHES `enterpriseUrl`), stores and refreshes tokens in `auth.json`,
   uses the `pi-ai` native provider in the orchestrator, and passes sealed
   credentials via fd 3 into `bwrap`.
3. `claude_sdk_token` (Anthropic 1P Pro/Max via `pi-claude-subscription`): binds
   the `claude` CLI binary read-only in `bwrap`, mounts a writable per-job
   `CLAUDE_CONFIG_DIR`, passes `CLAUDE_CODE_OAUTH_TOKEN` via fd 3 into
   `priority-board.ts` and `ClaudeSdkProvider` `childEnv`, strips conflicting
   API keys, and hides the token from agent bash subprocesses.
4. `aws_bedrock_sso_or_bearer` (Anthropic 3P AWS Bedrock): supports both
   `AWS_BEARER_TOKEN_BEDROCK` (via fd 3) and `AWS_PROFILE` plus `AWS_REGION`
   (via the AWS SDK chain and optional per-provider `env` in `auth.json`). A
   host-side SSO helper exports STS credentials, detects expired
   `~/.aws/sso/cache` sessions, and runs headless device-code re-auth.

## Consequences

- **Positive:** One versioned directory reproduces a full Pi setup with zero
  committed secrets.
- **Positive:** Adding or auditing a provider touches `provider_registry/` once,
  keeping `host.sh` and `secret_redaction.ts` aligned automatically.
- **Constraint introduced:** The profile validator rejects any secret file or
  literal token before launch or deploy.
- **Constraint introduced:** All sandboxed team lead secrets pass through fd 3
  or a host-managed sealed file rather than child bash environment variables.
- **Negative:** Host-side AWS SSO refresh adds a host dependency on AWS CLI or
  OIDC device-code calls because Pi and OMP lack `awsAuthRefresh`.

## Value delivered

- **New capability:** Reproducible Pi profiles and four-provider logins across
  OpenRouter, GitHub Copilot, Anthropic 1P, and AWS Bedrock.
- **Benefit:** Engineers switch providers and rebuild studios without manual
  template edits or credential leakage.
- **Beneficiary:** The engineer as developer and as operator.

## Maps to

Context `cobuilder-priority`, `priority-dev/hosts/durable/provider_registry`,
`priority-dev/hosts/durable/harness_profiles`,
`priority-dev/hosts/durable/coding_harness`,
`priority-dev/hosts/durable/model_settings`,
`priority-dev/hosts/durable/secret_sharing`,
`priority-dev/hosts/durable/stop_delivery`,
`priority-dev/team_lead_extension/priority-board.ts`, and
`priority-dev/tools/machines/lightning_studio/`.
