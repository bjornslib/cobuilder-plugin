# Rubric: Slice 10 — End-to-end four-provider matrix check, config validation, and OMP/Claude Code parity

Feature: harness-profiles-and-providers
Epic: harness-profiles-and-providers/H3
Slice goal: `priority.yaml` and `checkModel` validate models across all four provider auth kinds, and a cross-harness parity suite verifies Pi, OMP, and Claude Code config and auth exports with zero secret leaks.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

## Criteria

### C1 — host_config and checkModel validate all four provider auth kinds [CRITICAL]
**Must be true:** `host_config/model_check.ts` and `model_settings/host_models.ts` validate `orchestrator`, `team_lead`, and `sub_agent` models in `priority.yaml` across `openrouter` (`api_key`), `github-copilot` (`oauth_json`), `anthropic-subscription` (`claude_sdk_token`), and `amazon-bedrock` (`aws_bedrock_sso_or_bearer`), refusing missing auth material with clear error messages.
**Evidence to check:**
- Run `host_config/model_check_four_providers.test.ts` covering valid and missing credentials for all four providers.
**Scoring:**
- 1.0 — all four providers pass validation when configured and fail with exact missing auth cause when unconfigured
- 0.5 — three providers pass, one fails or gives a generic error
- 0.0 — `model_check.ts` still restricts orchestrator or team leads to the old 3 providers

### C2 — Cross-harness parity suite for Pi, OMP, and Claude Code [CRITICAL]
**Must be true:** `harness_profiles/cross_harness_parity.test.ts` exercises profile layout export and auth environment mapping for Pi (`PI_CODING_AGENT_DIR`), OMP (`~/.omp/agent/config.yml`, `models.yml`, `.omp-plugin/marketplace.json`), and Claude Code (`~/.claude/settings.json`, `CLAUDE_CONFIG_DIR`, OpenRouter `ANTHROPIC_BASE_URL`/`ANTHROPIC_AUTH_TOKEN`/`ANTHROPIC_API_KEY=""`), verifying zero secrets in all exported manifests.
**Evidence to check:**
- Run `harness_profiles/cross_harness_parity.test.ts`.
- Assert `validateZeroSecretProfile` passes every generated profile directory.
**Scoring:**
- 1.0 — Pi, OMP, and Claude Code parity cases all pass with zero secret leakage
- 0.5 — Pi and Claude Code pass, OMP descriptor parity is partial
- 0.0 — parity suite fails or leaks tokens into generated config files

### C3 — Boundary, fact-isolation, and redaction invariants hold across full suite
**Must be true:** `coding_harness/no_harness_facts.test.ts`, `no_probe_imports.test.ts`, `secret_redaction.test.ts`, and the full `npm test --workspace=priority-dev-durable-host` suite pass with zero failures.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host` after all edits.
**Scoring:**
- 1.0 — full suite passes with zero skipped or relaxed assertions on the new tests
- 0.5 — new tests pass, one unrelated check skipped due to missing local binary (`bwrap`/`dd`)
- 0.0 — any test in the suite fails

## Regression check

- Full durable host suite passes (`npm test --workspace=priority-dev-durable-host`).
- `git status` contains zero committed secrets, `auth.json`, `.credentials.json`, or `sessions/`.

## Out of scope — do not penalise

- Live production studio run against paid provider endpoints (requires operator login session)
- Full OMP or Claude Code RPC team-lead process runtime
