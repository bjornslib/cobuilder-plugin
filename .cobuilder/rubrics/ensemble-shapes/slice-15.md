# Rubric: Slice 15 — The page shows the shape and its reason

Feature: ensemble-shapes
Epic: ensemble-shapes/S5
Slice goal: Each ensemble shows its shape. Your message changes it afterwards, and no start waits for you.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Ensembles start immediately with shape and reason recorded [CRITICAL]
**Must be true:** Every orchestrator stores `shape` and `shapeReason` on `OrchestratorRecord` (`solo` by default) and starts immediately without waiting for an engineer approval card for the shape.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- ensemble_shape`.
- Verify a co-orchestrator starts with `shape` and `shapeReason` set and zero shape-approval attention items opened.
**Scoring:**
- 1.0 — `shape` and `shapeReason` persist across host restarts and no start waits on shape approval
- 0.5 — persists in memory, but default `solo` or restart persistence is untested
- 0.0 — shape selection blocks behind an approval gate, or `shapeReason` is missing

### C2 — The web page renders shape and reason on every ensemble row [CRITICAL]
**Must be true:** `GET /api/state` exposes `shape` and `shapeReason` for each ensemble, and the web page displays both on the ensemble row with no console errors.
**Evidence to check:**
- Run `engineer_channels/web_page/shape_row.test.ts` and inspect the served page in browser preview.
**Scoring:**
- 1.0 — shape name and reason display on every ensemble row with zero console errors
- 0.5 — API returns fields, but UI component or browser preview check is incomplete
- 0.0 — page does not show ensemble shape or reason

### C3 — Engineer message changes ensemble shape afterwards
**Must be true:** Sending a message to the orchestrator asking to change the shape updates `shape` and `shapeReason` via `set_ensemble_shape` and reflects on the page.
**Evidence to check:**
- Run the shape-override test in `ensemble_shape.test.ts` (`POST /api/answer` -> `set_ensemble_shape` -> updated `GET /api/state`).
**Scoring:**
- 1.0 — engineer message updates shape and reason dynamically and updates UI state
- 0.5 — tool updates record, but `POST /api/answer` end-to-end flow lacks a test
- 0.0 — shape is immutable after ensemble start

## Regression check

- All `chief-orchestrator` C1 to C3 tests pass.
- `boundary.yaml` records shape-metadata updates.

## Out of scope — do not penalise

- Live `builder-reviewer`, `fan-out`, and `specialists` runs (slices 16 to 18)
- Multi-ensemble chief starts inside a goal (slice 19)
