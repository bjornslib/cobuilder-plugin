# Rubric: Slice 8 — Anthropic 3P AWS Bedrock with bearer token and AWS profile SSO

Feature: harness-profiles-and-providers
Epic: harness-profiles-and-providers/H3
Slice goal: Orchestrator, stop reader, and sandboxed team lead authenticate AWS Bedrock using either `AWS_BEARER_TOKEN_BEDROCK` (via fd 3) or `AWS_PROFILE` plus `AWS_REGION` with per-provider `env`, and redact all AWS secrets.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

## Criteria

### C1 — Bearer token and AWS profile modes both resolve in provider_registry [CRITICAL]
**Must be true:** `bedrock_auth.ts` supports both `AWS_BEARER_TOKEN_BEDROCK` (delivered via fd 3 into `bwrap`, absent from agent bash `env`) and `AWS_PROFILE` plus `AWS_REGION` (supporting optional per-provider `env` in `auth.json` and AWS SDK chain).
**Evidence to check:**
- Run `provider_registry/bedrock_auth.test.ts`.
- Verify fd-3 payload carries bearer token cleanly and profile mode forwards `AWS_PROFILE` and `AWS_REGION` without copying raw `~/.aws/sso/cache` into the profile template.
**Scoring:**
- 1.0 — both bearer token (via fd 3) and `AWS_PROFILE` + `AWS_REGION` modes resolve and pass tests
- 0.5 — bearer mode works, `AWS_PROFILE` + `AWS_REGION` or `auth.json` `env` override fails
- 0.0 — Bedrock auth fails or puts `AWS_BEARER_TOKEN_BEDROCK` into agent bash `env`

### C2 — Orchestrator and stop reader support Bedrock models [CRITICAL]
**Must be true:** `orchestrator_model.ts` (`realModels`) and `stop_reader_launch.ts` (`stopReaderWrap`) resolve `amazon-bedrock/*` models through `provider_registry` without hardcoded branches.
**Evidence to check:**
- Run `stop_delivery/stop_reader_launch_bedrock.test.ts` and `conversation_host/` Bedrock tests.
**Scoring:**
- 1.0 — both orchestrator and stop reader construct valid Bedrock provider configs from registry
- 0.5 — orchestrator works, stop reader lacks Bedrock mapping
- 0.0 — `amazon-bedrock` throws unsupported provider error

### C3 — AWS secrets are redacted across all host outputs
**Must be true:** `secret_redaction` covers `AWS_BEARER_TOKEN_BEDROCK`, `AWS_SECRET_ACCESS_KEY`, and `AWS_SESSION_TOKEN` via `provider_registry`.
**Evidence to check:**
- Run `secret_redaction.test.ts` with sample AWS bearer, secret key, and session tokens.
**Scoring:**
- 1.0 — all three AWS secret values redact cleanly
- 0.5 — bearer token redacts, temporary STS keys miss redaction
- 0.0 — AWS credentials appear in plain text in transcripts or logs

## Regression check

- Full durable host suite passes.
- Existing `openrouter`, `nvidia`, `ollama`, `github-copilot`, and `anthropic-subscription` tests pass.

## Out of scope — do not penalise

- Automatic AWS SSO expiry detection and device-code refresh (Slice 9)
- `host_config/model_check.ts` 4-provider matrix (Slice 10)
