# Rubric: Slice 19 — The chief starts and stops ensembles inside your goal

Feature: ensemble-shapes
Epic: ensemble-shapes/S6
Slice goal: A start with approved repos and secrets, inside the budget, needs no card, and the chief tells you. Any other start shows the card of `chief-orchestrator` slice 2.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Cardless chief start and stop inside an approved goal with engineer notification [CRITICAL]
**Must be true:** Inside an engineer's goal, when every requested repo is already approved for the goal (`priority.goal_repo_grants`), every requested secret is already approved for that goal, and `spendAllowed` is true, the chief starts and stops co-orchestrator ensembles directly without creating a start card, and sends a notification to the engineer each time.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- chief_goal_start`.
- Verify co-orchestrator starts and stops without a `StartCard` and records an engineer notice in the inbox/Telegram outbox.
**Scoring:**
- 1.0 — direct start and stop work inside budget/grants with zero start card and reliable engineer notification
- 0.5 — direct start works, but direct stop or engineer notification lacks a test
- 0.0 — chief still blocks on a start card when already approved, or starts silently without notifying

### C2 — Any unapproved repo, new secret, outside-goal start, or budget limit falls back to the start card [CRITICAL]
**Must be true:** If the start names an unapproved repo, a secret not approved for that goal, runs outside an engineer goal, or lacks budget, the chief does NOT start directly and falls back to the start card of `chief-orchestrator` slice 2 (or budget refusal when at budget).
**Evidence to check:**
- Run negative cases in `chief_goal_start.test.ts`: unapproved repo, new unapproved secret, outside-goal proposal, and over-budget proposal.
- Confirm zero direct co-orchestrators start and a start card (or budget refusal) is produced.
**Scoring:**
- 1.0 — all four fallback/refusal cases hold and never bypass engineer approval or budget
- 0.5 — repo and secret fallbacks tested, outside-goal or budget case lacks coverage
- 0.0 — chief starts an ensemble directly with an unapproved secret, unapproved repo, or over budget

### C3 — Direct starts isolate goals and preserve grant boundaries
**Must be true:** Grants from goal A never allow direct chief ensemble starts in goal B, and host restarts restore directly started ensembles identically to card-started ones (`restoreOrchestrators`).
**Evidence to check:**
- Run cross-goal isolation and host restart cases in `chief_goal_start.test.ts`.
**Scoring:**
- 1.0 — cross-goal isolation and restart restoration both pass
- 0.5 — isolation works, restart restoration untested
- 0.0 — direct ensembles fail to restore on host restart or leak grants across goals

## Regression check

- All `chief-orchestrator` C1 to C3 tests pass (`start_card`, `confirm_start`, `restore_orchestrators`).
- `boundary.yaml` records `chief_goal_start.ts`.

## Out of scope — do not penalise

- Swarm YAML file parsing (slice 20)
- Rules files outside an engineer goal (`chief-orchestrator` slice 22)
