# Rubric: Slice 7 — Anthropic 1P Pro/Max via pi-claude-subscription in bwrap

Feature: harness-profiles-and-providers
Epic: harness-profiles-and-providers/H3
Slice goal: A sandboxed Pi lead runs on Anthropic 1P via `pi-claude-subscription` with read-only `claude` CLI bind, writable per-job `CLAUDE_CONFIG_DIR`, and `CLAUDE_CODE_OAUTH_TOKEN` piped via fd 3 into `ClaudeSdkProvider` `childEnv` while stripped from agent bash subprocesses.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

## Criteria

### C1 — Sandbox mounts claude CLI read-only and isolates per-job CLAUDE_CONFIG_DIR [CRITICAL]
**Must be true:** For `claude_sdk_token` leads, `team_lead_launch` reads `pathToClaudeCodeExecutable` from `claude-sdk.json`, binds the `claude` binary read-only into `bwrap`, mounts a writable per-job `CLAUDE_CONFIG_DIR` inside the job folder, and strips `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, and `CLAUDE_CODE_USE_BEDROCK`.
**Evidence to check:**
- Run `provider_registry/claude_sdk_auth.test.ts` and `secret_sharing/team_lead_launch_claude_sdk.test.ts`.
- Inspect generated `bwrap` argv for `--ro-bind` on `claude` binary, `--bind` on job `CLAUDE_CONFIG_DIR`, and unset conflicting env vars.
**Scoring:**
- 1.0 — read-only binary bind, per-job `CLAUDE_CONFIG_DIR`, and conflicting key stripping all verified
- 0.5 — mounts work, but `CLAUDE_CONFIG_DIR` is shared across jobs or `CLAUDE_CODE_USE_BEDROCK` is not stripped
- 0.0 — `claude` binary is writable or `CLAUDE_CONFIG_DIR` points to host `~/.claude`

### C2 — CLAUDE_CODE_OAUTH_TOKEN flows via fd 3 into ClaudeSdkProvider childEnv only [CRITICAL]
**Must be true:** `CLAUDE_CODE_OAUTH_TOKEN` arrives over fd 3 into `priority-board.ts` and passes into `ClaudeSdkProvider` `childEnv` without writing `process.env`, preserving Pi's agent loop and in-process MCP server while keeping `CLAUDE_CODE_OAUTH_TOKEN` invisible to agent bash subprocesses.
**Evidence to check:**
- Verify `priority-board.ts` never assigns `process.env.CLAUDE_CODE_OAUTH_TOKEN`.
- Run test proving an agent bash command inside the sandbox sees empty `CLAUDE_CODE_OAUTH_TOKEN` while `ClaudeSdkProvider` receives the token in `childEnv`.
**Scoring:**
- 1.0 — fd-3 delivery into `childEnv` works, Pi tools/MCP loop stays active, and bash subprocesses see zero token
- 0.5 — fd-3 delivery works, but bash subprocess isolation is not tested
- 0.0 — `CLAUDE_CODE_OAUTH_TOKEN` appears in sandbox `process.env` or agent bash `env`

### C3 — OAuth token redaction and non-interference with other providers
**Must be true:** `secret_redaction` redacts `CLAUDE_CODE_OAUTH_TOKEN`, and having `pi-claude-subscription` installed in the profile does not strip `OPENROUTER_API_KEY` or `AWS_BEARER_TOKEN_BEDROCK` when a lead runs on another provider.
**Evidence to check:**
- Run `secret_redaction.test.ts` and a cross-provider launch test verifying an OpenRouter or Bedrock lead is unaffected.
**Scoring:**
- 1.0 — token redacted and other providers run unimpaired
- 0.5 — token redacted, but cross-provider isolation test missing
- 0.0 — `CLAUDE_CODE_OAUTH_TOKEN` leaks in logs or breaks non-1P runs

## Regression check

- Full durable host suite passes.
- `no_harness_facts.test.ts` stays green.

## Out of scope — do not penalise

- AWS Bedrock bearer or SSO authentication (Slices 8 and 9)
- `host_config/model_check.ts` full 4-provider matrix (Slice 10)
