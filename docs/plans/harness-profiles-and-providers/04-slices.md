# Slices: harness-profiles-and-providers

Gate 4a for epics H1 to H3 of `harness-profiles-and-providers`. The rows are
in build order. Layer A (`H1`) builds first so the saved profile and adapter
boundaries exist before Layer B (`H2`, `H3`) wires the four provider auth flows.

Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

Rubrics path: `.cobuilder/rubrics/harness-profiles-and-providers/`

## Order inside this program

A slice needs the slices above it in its own epic, plus these cross-epic links:

- Slice 4 (`H2`) needs Slice 3 (`H1`) so provider keys and profile config files
  connect through `HarnessProfileAdapter` and `coding_harness/` with no Pi
  facts outside `coding_harness/pi/`.
- Slice 5 (`H2`) needs Slice 4 (`H2`) and Slice 3 (`H1`) for the Claude Code
  env mapping.
- Slice 6 (`H2`) needs Slice 4 (`H2`).
- Slice 7 (`H3`) needs Slice 2 (`H1`, for `claude-sdk.json` and pinned
  `pi-claude-subscription`) and Slice 4 (`H2`).
- Slice 8 (`H3`) needs Slice 4 (`H2`).
- Slice 9 (`H3`) needs Slice 8 (`H3`).
- Slice 10 (`H3`) needs Slices 3, 5, 6, 7, 8, and 9.

## Program slices

| # | Epic | Slice | Ends with | Score | State |
|---|---|---|---|---|---|
| | **`harness-profiles-and-providers/H1` — Saved reproducible harness profile.** Zero-secret versioned Pi profile, deterministic hydration, and OMP/Claude Code adapter boundaries. | | | | |
| 1 | `harness-profiles-and-providers/H1` | **Profile manifest, zero-secret template, and gitignore guard** | A committed Pi profile template holds pinned `settings.json`, `$VAR`-only `models.json`, `claude-plugins.json`, `claude-sdk.json`, `mcp.json`, and `npm/package-lock.json`, and passes zero-secret validation that rejects `auth.json`, `sessions/`, `*.local.json`, `.credentials.json`, and AWS SSO cache files. | — | pending |
| 2 | `harness-profiles-and-providers/H1` | **Deterministic profile hydration on host and studio** | One hydration command installs pinned packages with `npm ci`, updates extensions, and applies `claude-plugins.json` without modifying tracked files, and `team_lead_launch.sh` boots a sandboxed Pi lead from the hydrated template. | — | pending |
| 3 | `harness-profiles-and-providers/H1` | **Harness profile adapter port for Pi, OMP, and Claude Code** | `HarnessProfileAdapter` supplies the Pi layout to the host and emits schema-valid OMP and Claude Code profile manifests behind `coding_harness/`, while `no_harness_facts.test.ts` stays green. | — | pending |
| | **`harness-profiles-and-providers/H2` — Unified provider registry and API/OAuth auth.** Single provider registry fixing all five hardcoded files and two key-list gaps, plus OpenRouter and GitHub Copilot. | | | | |
| 4 | `harness-profiles-and-providers/H2` | **Single provider registry replacing five hardcoded files and two key gaps** | `provider_registry` replaces the hardcoded 3-provider branches in `orchestrator_model.ts`, `host_models.ts`, `team_lead_launch.sh`, `priority-board.ts`, and `stop_reader_launch.ts`, fixes `host.sh:36` (`OLLAMA_API_KEY`) and `secret_redaction.ts:13` (`NVIDIA_API_KEY`), and keeps existing `openrouter`, `nvidia`, and `ollama` paths passing. | — | pending |
| 5 | `harness-profiles-and-providers/H2` | **OpenRouter cross-harness key piping and Claude Code env mapping** | An OpenRouter team lead receives its key via fd 3 (`!command` or `.env` source) without exposing `OPENROUTER_API_KEY` to agent bash subprocesses, and the Claude Code adapter emits `ANTHROPIC_BASE_URL`, `ANTHROPIC_AUTH_TOKEN`, and `ANTHROPIC_API_KEY=""`. | — | pending |
| 6 | `harness-profiles-and-providers/H2` | **GitHub Copilot OAuth device flow and sealed auth injection** | Headless OAuth 2.0 device flow (including GHES `enterpriseUrl`) stores and auto-refreshes tokens in gitignored host `auth.json`, drives the orchestrator via `pi-ai`, and injects sealed credentials via fd 3 into `bwrap` with tokens redacted. | — | pending |
| | **`harness-profiles-and-providers/H3` — Anthropic 1P SDK, AWS Bedrock SSO, and portability.** Anthropic 1P Pro/Max, AWS Bedrock bearer and SSO with host device-code refresh, and four-provider validation. | | | | |
| 7 | `harness-profiles-and-providers/H3` | **Anthropic 1P Pro/Max via pi-claude-subscription in bwrap** | A sandboxed Pi lead runs on Anthropic 1P via `pi-claude-subscription` with read-only `claude` CLI bind, writable per-job `CLAUDE_CONFIG_DIR`, and `CLAUDE_CODE_OAUTH_TOKEN` piped via fd 3 into `ClaudeSdkProvider` `childEnv` while stripped from agent bash subprocesses. | — | pending |
| 8 | `harness-profiles-and-providers/H3` | **Anthropic 3P AWS Bedrock with bearer token and AWS profile SSO** | Orchestrator, stop reader, and sandboxed team lead authenticate AWS Bedrock using either `AWS_BEARER_TOKEN_BEDROCK` (via fd 3) or `AWS_PROFILE` plus `AWS_REGION` with per-provider `env`, and redact all AWS secrets. | — | pending |
| 9 | `harness-profiles-and-providers/H3` | **Host-side AWS SSO credential export, expiry detection, and device-code re-auth** | Host-side SSO helper detects expired `~/.aws/sso/cache` or STS credentials, triggers headless device-code re-auth, exports short-lived STS tokens via fd 3 into `bwrap`, and keeps `~/.aws/sso/cache` out of saved profiles and child shells. | — | pending |
| 10 | `harness-profiles-and-providers/H3` | **End-to-end four-provider matrix check, config validation, and OMP/Claude Code parity** | `priority.yaml` and `checkModel` validate models across all four provider auth kinds, and a cross-harness parity suite verifies Pi, OMP, and Claude Code config and auth exports with zero secret leaks. | — | pending |
