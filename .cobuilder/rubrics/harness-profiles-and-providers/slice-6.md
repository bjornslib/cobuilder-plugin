# Rubric: Slice 6 — GitHub Copilot OAuth device flow and sealed auth injection

Feature: harness-profiles-and-providers
Epic: harness-profiles-and-providers/H2
Slice goal: Headless OAuth 2.0 device flow (including GHES `enterpriseUrl`) stores and auto-refreshes tokens in gitignored host `auth.json`, drives the orchestrator via `pi-ai`, and injects sealed credentials via fd 3 into `bwrap` with tokens redacted.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

## Criteria

### C1 — Headless OAuth 2.0 device flow and GHES enterpriseUrl support [CRITICAL]
**Must be true:** `copilot_oauth.ts` executes a headless OAuth 2.0 device flow returning `userCode` and `verificationUri`, supports both public GitHub and GHES `enterpriseUrl`, writes tokens atomically to gitignored `auth.json` with mode `0600`, and auto-refreshes expired tokens.
**Evidence to check:**
- Run `provider_registry/copilot_oauth.test.ts` with mock fetch endpoints for public GitHub and GHES `enterpriseUrl`.
- Assert `auth.json` file mode is `0600` and expired tokens refresh before return.
**Scoring:**
- 1.0 — standard and GHES flows, atomic `0600` persistence, and auto-refresh all pass
- 0.5 — standard GitHub flow works, but GHES `enterpriseUrl` or auto-refresh fails
- 0.0 — device flow requires a local browser redirect or stores tokens in tracked files

### C2 — Orchestrator native pi-ai Copilot wiring and fd-3 sandbox delivery [CRITICAL]
**Must be true:** `orchestrator_model.ts` resolves `github-copilot/*` models using the `pi-ai` native Copilot provider, and `team_lead_launch` delivers sealed Copilot credentials over fd 3 into `priority-board.ts` so agent bash subprocesses cannot read `auth.json` or refresh tokens.
**Evidence to check:**
- Run `conversation_host/orchestrator_copilot.test.ts` and fd-3 launch tests.
- Confirm child bash subprocess `env` and filesystem inside `bwrap` contain no host `auth.json` or refresh token.
**Scoring:**
- 1.0 — orchestrator uses `pi-ai` Copilot provider and sandboxed lead authenticates via fd 3 with zero bash leakage
- 0.5 — orchestrator works, but sandboxed lead binds host `auth.json` directly into worktree or bash env
- 0.0 — `github-copilot` fails in orchestrator or exposes refresh tokens inside `bwrap`

### C3 — Copilot OAuth tokens are redacted across logs and transcripts
**Must be true:** `secret_redaction` learns active Copilot access and refresh tokens from `auth_store` and redacts them from transcripts and orchestrator messages.
**Evidence to check:**
- Run `secret_redaction.test.ts` with mock Copilot access and refresh tokens.
**Scoring:**
- 1.0 — both access and refresh tokens are redacted cleanly
- 0.5 — access token redacted, refresh token missed
- 0.0 — Copilot tokens appear unredacted

## Regression check

- Full durable host suite passes.
- Profile validator still rejects any `auth.json` inside tracked profile directories.

## Out of scope — do not penalise

- Anthropic 1P `pi-claude-subscription` (Slice 7)
- AWS Bedrock bearer or SSO auth (Slices 8 and 9)
