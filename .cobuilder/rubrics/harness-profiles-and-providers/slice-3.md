# Rubric: Slice 3 — Harness profile adapter port for Pi, OMP, and Claude Code

Feature: harness-profiles-and-providers
Epic: harness-profiles-and-providers/H1
Slice goal: `HarnessProfileAdapter` supplies the Pi layout to the host and emits schema-valid OMP and Claude Code profile manifests behind `coding_harness/`, while `no_harness_facts.test.ts` stays green.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

## Criteria

### C1 — HarnessProfileAdapter isolates Pi facts cleanly [CRITICAL]
**Must be true:** `HarnessProfileAdapter` defines a harness-neutral contract (`layout()`, `validate()`, `exportConfig()`), and `pi_profile_adapter.ts` owns all Pi profile paths (`PI_CODING_AGENT_DIR`, `settings.json`, `models.json`, `claude-plugins.json`, `claude-sdk.json`, `mcp.json`).
**Evidence to check:**
- Run `coding_harness/no_harness_facts.test.ts` and `harness_profiles/profile_adapter.test.ts`.
- Grep durable core modules outside `coding_harness/pi/` and `harness_profiles/pi/` for Pi config filenames.
**Scoring:**
- 1.0 — `no_harness_facts.test.ts` passes and zero Pi profile names appear outside the Pi adapter folders
- 0.5 — adapter works, but one Pi filename leaked into a shared launch or host module
- 0.0 — `no_harness_facts.test.ts` fails

### C2 — OMP and Claude Code adapters emit schema-valid profile descriptors
**Must be true:** `omp_profile_adapter.ts` models `~/.omp/agent/config.yml`, `models.yml`, `agent.db` (ignored), and `.omp-plugin/marketplace.json`. `claude_code_profile_adapter.ts` models `~/.claude/settings.json`, `CLAUDE_CONFIG_DIR`, `extraKnownMarketplaces`, and `enabledPlugins`.
**Evidence to check:**
- Run `harness_profiles/profile_adapter.test.ts` verifying both adapters' layouts, ignored files, and exported zero-secret manifests.
**Scoring:**
- 1.0 — both OMP and Claude Code adapters emit complete, zero-secret manifests and ignored globs
- 0.5 — one adapter is complete, the other misses marketplace or ignored state fields
- 0.0 — OMP or Claude Code adapters are missing or emit secret fields

### C3 — Boundary record reflects new module edges
**Must be true:** `docs/architecture/contexts/cobuilder-priority/boundary.yaml` documents `harness_profiles/` with no forbidden cross-host imports into `hosts/pi/` or `hosts/claude-code/`.
**Evidence to check:**
- Inspect `boundary.yaml` and run boundary/import checks in `durable`.
**Scoring:**
- 1.0 — `boundary.yaml` is updated accurately and no forbidden imports exist
- 0.5 — no forbidden imports exist, but `boundary.yaml` update is incomplete
- 0.0 — `hosts/durable` imports directly from `hosts/pi` or `hosts/claude-code`

## Regression check

- Full `npm test --workspace=priority-dev-durable-host` passes.
- `no_harness_facts.test.ts` passes with zero offenders.

## Out of scope — do not penalise

- Running live OMP or Claude Code RPC team-lead loops
- Unified four-provider registry changes (Slices 4 to 10)
