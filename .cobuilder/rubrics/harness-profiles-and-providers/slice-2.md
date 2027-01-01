# Rubric: Slice 2 — Deterministic profile hydration on host and studio

Feature: harness-profiles-and-providers
Epic: harness-profiles-and-providers/H1
Slice goal: One hydration command installs pinned packages with `npm ci`, updates extensions, and applies `claude-plugins.json` without modifying tracked files, and `team_lead_launch.sh` boots a sandboxed Pi lead from the hydrated template.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host && uv run pytest tests/tools -q`

## Criteria

### C1 — Hydration validates first and installs deterministically [CRITICAL]
**Must be true:** `hydrateProfile` validates zero secrets first, runs `npm ci --omit=peer --legacy-peer-deps` from `npm/package-lock.json`, updates extensions (`pi update --extensions` when online), and reconciles `claude-plugins.json` (`pi-claude-marketplace`) without mutating tracked source files.
**Evidence to check:**
- Run `harness_profiles/profile_hydrate.test.ts` with fake `ProcessPort`.
- Confirm validation failure aborts hydration before any install step runs.
**Scoring:**
- 1.0 — validation gate, `npm ci`, extension update, and plugin apply all run in order without mutating source
- 0.5 — hydration installs packages, but skips validation or mutates the tracked source folder
- 0.0 — hydration fails on clean template or uses unpinned `npm install`

### C2 — Studio startup and deploy scripts hydrate from the saved profile
**Must be true:** `priority-dev/tools/machines/lightning_studio/on_start.sh` and `deploy.sh` hydrate `team-lead-agent` from `priority-dev/harness_profiles/pi/`, and `test_studio_deploy.py` verifies the flow.
**Evidence to check:**
- Read `on_start.sh` and `deploy.sh` changes and run `uv run pytest tests/tools -q`.
**Scoring:**
- 1.0 — both scripts use the saved profile template and `tests/tools` passes
- 0.5 — one script uses the saved profile, the other still expects manual setup
- 0.0 — studio scripts ignore `harness_profiles/pi/`

### C3 — Sandboxed launch keeps template `npm` read-only and clean [CRITICAL]
**Must be true:** `team_lead_launch.sh` in `bwrap` mode binds the hydrated `npm` folder read-only and builds a fresh per-lead agent folder from the zero-secret template without carrying over `auth.json` or old lead writes.
**Evidence to check:**
- Run `secret_sharing/` launch tests covering template copy and `--ro-bind` of `npm`.
**Scoring:**
- 1.0 — `npm` is read-only inside `bwrap` and no stale state or `auth.json` leaks across starts
- 0.5 — template copies cleanly, but `npm` bind or stale cleanup is untested
- 0.0 — lead can mutate shared `npm` packages or reuse another lead's secret files

## Regression check

- All durable host tests and `tests/tools` pytest cases pass.
- `git diff` shows no runtime `node_modules` or `auth.json` inside tracked folders.

## Out of scope — do not penalise

- OMP and Claude Code profile adapters (Slice 3)
- Replacing the five hardcoded provider lists (Slice 4)
