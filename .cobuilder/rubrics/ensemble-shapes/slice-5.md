# Rubric: Slice 5 — You set a budget for a goal and see the spend

Feature: ensemble-shapes
Epic: ensemble-shapes/S2
Slice goal: A goal shows its spend, its budget, and what the host cannot count. It counts each team lead of the goal.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Only the engineer sets or clears a goal budget [CRITICAL]
**Must be true:** `POST /api/cost-target` requires the page bearer token and accepts only `usd > 0` or `null` (to clear). No model tool, board post, or team lead input can set or clear a budget.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- web_gateway goal_spend`.
- Test requests with no token, `0`, negative `usd`, non-numeric values, an unknown target id, and `null` after setting.
- Inspect orchestrator and team lead tool lists to confirm no budget-writing tool exists.
**Scoring:**
- 1.0 — invalid and unauthenticated requests change nothing, `null` clears, and no agent tool exists
- 0.5 — token check holds, but one invalid value case lacks a test
- 0.0 — a model tool or unauthenticated request sets or clears a budget

### C2 — Lead high-water spend never drops across restarts [CRITICAL]
**Must be true:** `goalSpend` sums the orchestrator `UsageDoc` cost and each goal team lead's `stats(childId)` cost, persisting the largest cost seen per lead so editing a session file downward or restarting the host never reduces spend. Separate goals do not mix spend.
**Evidence to check:**
- Run `cost_target/goal_spend.test.ts`.
- Script lead cost `2.00`, then `1.00`, restart the host, and assert spend stays `>= 2.00`.
- Add usage to one goal and verify another goal's spend stays unchanged.
**Scoring:**
- 1.0 — sum is accurate, high-water mark survives host restart, and goals stay isolated
- 0.5 — sum is accurate, but high-water mark resets on restart
- 0.0 — spend drops when a lead lowers its stats, or mixes two goals

### C3 — Uncounted sources and unknown model prices are disclosed
**Must be true:** `Spend` and the page always name uncounted sources (stop reader, inspector, decider) and list any active model with tokens and no price (`unknownPriceModels`) instead of counting it as zero.
**Evidence to check:**
- Run a goal on a model with tokens and no price and read `GET /api/state` and `goalSpend`.
**Scoring:**
- 1.0 — uncounted sources are named and unpriced models appear explicitly
- 0.5 — uncounted list is shown, but unpriced token usage silently reads as `$0`
- 0.0 — spend presents as complete without disclosure

### C4 — Page shows spend, budget, and `Not enforced yet`
**Must be true:** Each goal row shows current spend (`$x`), budget (`No budget` or `$x of $y` with a bar), `Not enforced yet` when a budget is set, and validates edits inline.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- cost_field` and inspect the served page in a browser preview with zero console errors.
**Scoring:**
- 1.0 — all budget display states, set/clear actions, and invalid input error text work with no console error
- 0.5 — state API exposes fields, but browser UI check was skipped or one state is wrong
- 0.0 — spend or budget does not display on the page

## Regression check

- All existing durable-host tests pass.
- `docs/architecture/contexts/cobuilder-priority/boundary.yaml` records `cost_target/` and its edges.

## Out of scope — do not penalise

- Stopping turns, team leads, or provider recovery at the budget (slice 6)
- Co-orchestrator start cards (`chief-orchestrator` C1)
