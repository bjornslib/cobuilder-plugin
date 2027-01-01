# Rubric: Slice 4 — Single provider registry replacing five hardcoded files and two key gaps

Feature: harness-profiles-and-providers
Epic: harness-profiles-and-providers/H2
Slice goal: `provider_registry` replaces the hardcoded 3-provider branches in all five host files, fixes `host.sh:36` (`OLLAMA_API_KEY`) and `secret_redaction.ts:13` (`NVIDIA_API_KEY`), and keeps existing OpenRouter, NVIDIA, and Ollama paths passing.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host && uv run pytest tests/tools -q`

## Criteria

### C1 — All five hardcoded provider sites delegate to provider_registry [CRITICAL]
**Must be true:** `orchestrator_model.ts`, `host_models.ts`, `team_lead_launch.sh`, `priority-board.ts`, and `stop_reader_launch.ts` contain no hardcoded 3-provider (`openrouter`, `nvidia`, `ollama`) branch or static key list, reading instead from `provider_registry`.
**Evidence to check:**
- Read each of the five files and run `rg -n "NVIDIA_API_KEY|OLLAMA_API_KEY|OPENROUTER_API_KEY" priority-dev/hosts/durable priority-dev/team_lead_extension priority-dev/tools`.
- Run `provider_registry/provider_registry.test.ts`.
**Scoring:**
- 1.0 — all five files delegate cleanly to the registry with zero duplicated 3-provider lists
- 0.5 — four files migrated, one still keeps a hardcoded fallback
- 0.0 — hardcoded provider branches remain across multiple files

### C2 — Both known key-list gaps are fixed and locked against drift [CRITICAL]
**Must be true:** `priority-dev/tools/machines/lightning_studio/host.sh` exports `OLLAMA_API_KEY` alongside `OPENROUTER_API_KEY` and `NVIDIA_API_KEY` (or reads the registry key list), and `secret_sharing/secret_redaction.ts` includes `NVIDIA_API_KEY` in `DEFAULT_KEY_NAMES` via the registry.
**Evidence to check:**
- Inspect `host.sh` around line 36 and `secret_redaction.ts` around line 13.
- Run `secret_sharing/secret_redaction.test.ts` and `uv run pytest tests/tools -q`.
**Scoring:**
- 1.0 — both gaps are fixed, derived from or tested against `provider_registry`, and both suites pass
- 0.5 — both keys are added statically, without a registry parity test
- 0.0 — either `OLLAMA_API_KEY` in `host.sh` or `NVIDIA_API_KEY` in `secret_redaction.ts` is still missing

### C3 — Existing OpenRouter, NVIDIA, and Ollama behavior stays intact
**Must be true:** Orchestrator `realModels`, `machineModelKeys`, `stopReaderWrap`, and `team_lead_launch.sh` fd-3 key piping continue to work identically for `openrouter`, `nvidia`, and `ollama`.
**Evidence to check:**
- Run `model_settings/`, `stop_delivery/stop_reader_launch.test.ts`, and `conversation_host/` tests.
**Scoring:**
- 1.0 — all existing provider tests pass without regression
- 0.5 — tests pass after relaxing assertions
- 0.0 — any of `openrouter`, `nvidia`, or `ollama` regresses

## Regression check

- Full durable host suite and `tests/tools` pass.
- Redaction tests verify `OPENROUTER_API_KEY`, `NVIDIA_API_KEY`, and `OLLAMA_API_KEY` values are replaced with `[secret]`.

## Out of scope — do not penalise

- GitHub Copilot OAuth device flow (Slice 6)
- Anthropic 1P `pi-claude-subscription` or AWS Bedrock SSO (Slices 7 to 9)
