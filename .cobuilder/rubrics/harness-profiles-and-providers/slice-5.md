# Rubric: Slice 5 — OpenRouter cross-harness key piping and Claude Code env mapping

Feature: harness-profiles-and-providers
Epic: harness-profiles-and-providers/H2
Slice goal: An OpenRouter team lead receives its key via fd 3 (`!command` or `.env` source) without exposing `OPENROUTER_API_KEY` to agent bash subprocesses, and the Claude Code adapter emits `ANTHROPIC_BASE_URL`, `ANTHROPIC_AUTH_TOKEN`, and `ANTHROPIC_API_KEY=""`.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

## Criteria

### C1 — Host resolves `!command` and pipes OpenRouter key over fd 3 without env leakage [CRITICAL]
**Must be true:** Host-side `api_key_auth.ts` resolves env vars or `auth.json` `!command` entries on the host before launch, streams the OpenRouter key over fd 3 (`PRIORITY_KEY_FD=3`) into `priority-board.ts`, and closes fd 3 so agent bash subprocesses see zero `OPENROUTER_API_KEY` in `env`.
**Evidence to check:**
- Run `provider_registry/api_key_auth.test.ts` and `secret_sharing/team_lead_launch_fd3.test.ts`.
- Verify a simulated bash tool invocation inside the sandbox cannot read `OPENROUTER_API_KEY` or fd 3.
**Scoring:**
- 1.0 — host resolves `!command` and `.env`, pipes key via fd 3, and child bash `env` holds no key
- 0.5 — `.env` works via fd 3, but `!command` resolution fails or runs inside sandbox
- 0.0 — `OPENROUTER_API_KEY` leaks into agent bash environment

### C2 — Claude Code OpenRouter env mapping matches exact compatibility vars [CRITICAL]
**Must be true:** The registry and Claude Code profile adapter map OpenRouter credentials to `ANTHROPIC_BASE_URL=https://openrouter.ai/api`, `ANTHROPIC_AUTH_TOKEN=<key>`, and `ANTHROPIC_API_KEY=""`.
**Evidence to check:**
- Run unit test asserting `claudeCodeOpenRouterEnv(key)` and Claude Code adapter `exportConfig` output.
**Scoring:**
- 1.0 — all three variables match exact names and values (`ANTHROPIC_API_KEY` is explicit empty string `""`)
- 0.5 — `ANTHROPIC_BASE_URL` and `ANTHROPIC_AUTH_TOKEN` set, but `ANTHROPIC_API_KEY=""` omitted
- 0.0 — mapping is missing or sets `ANTHROPIC_API_KEY` to the OpenRouter key

### C3 — OpenRouter routing ignore list and redaction stay active
**Must be true:** `openRouterIgnore()` routing rules still apply to OpenRouter models and `secret_redaction` redacts any resolved `!command` key value.
**Evidence to check:**
- Run `conversation_host/` and `secret_redaction.test.ts` with a `!command`-resolved secret value.
**Scoring:**
- 1.0 — routing rules and redaction cover resolved `!command` keys
- 0.5 — routing works, but `!command` key value is not registered in redactor
- 0.0 — `!command` secret appears unredacted in orchestrator output

## Regression check

- Full durable host suite passes.
- `no_harness_facts.test.ts` stays green.

## Out of scope — do not penalise

- GitHub Copilot OAuth device flow (Slice 6)
- Anthropic 1P `pi-claude-subscription` or AWS Bedrock (Slices 7 to 9)
