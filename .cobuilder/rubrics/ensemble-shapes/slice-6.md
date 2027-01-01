# Rubric: Slice 6 — A goal stops at its budget

Feature: ensemble-shapes
Epic: ensemble-shapes/S2
Slice goal: At the budget, its turns and team leads stop, no recovery starts them again, and one item offers Raise or Stop. A goal with no budget runs on.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Goal stops completely at its budget while unbudgeted goals run on [CRITICAL]
**Must be true:** When spend reaches the goal budget, the host aborts running orchestrator turns, stops every team lead of that goal, opens exactly one `cost-target` item with Raise and Stop, and leaves goals without a budget running. A budget on one lead stops only that lead.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- stop_at_target`.
- Verify running processes stop, one `cost-target` item opens, and an unbudgeted goal continues running.
**Scoring:**
- 1.0 — running turn aborts, all goal leads stop, one `cost-target` item opens, single-lead target is isolated, and unbudgeted goals continue
- 0.5 — leads stop, but turn abort or single-lead isolation is untested
- 0.0 — goal continues spending past its budget or stops another goal

### C2 — Nothing restarts, steers, or recovers a stopped goal [CRITICAL]
**Must be true:** `spendAllowed` blocks `start_team_lead`, `steer_team_lead`, stop reading, board wake, Allow presses, `restart_team_lead`, host restart resume, engineer messages (refused with reason), and S1 `providerRecovery` timers and switches.
**Evidence to check:**
- Run `stop_at_target.test.ts` and `provider_recovery.test.ts` budget-stop cases.
- Trigger a provider failure wait or fallback switch while the goal is at budget and assert zero restarts, zero model switches, and zero steers.
- Send an engineer message to the stopped goal and confirm refusal with the budget reason.
**Scoring:**
- 1.0 — every execution path including S1 `providerRecovery` is blocked and tested
- 0.5 — start and steer are blocked, but `providerRecovery` or one other path is untested
- 0.0 — S1 recovery or any other path restarts or spends after budget is hit

### C3 — Unpriced tokens stop a budgeted goal [CRITICAL]
**Must be true:** When a goal has a budget and records tokens on a model with no price (`unknownPriceModels`), `spendAllowed` returns `false`, the goal stops, and the item states the missing price as the cause.
**Evidence to check:**
- Run the unpriced-model test in `cost_target/stop_at_target.test.ts`.
**Scoring:**
- 1.0 — goal stops and `cost-target` item names the missing price
- 0.5 — stops without naming the missing price
- 0.0 — budgeted goal keeps running with unpriced tokens

### C4 — Raise, clear, or Stop resolves the wait safely
**Must be true:** Raising to `<= spend` keeps the goal stopped and item open. Raising above spend or clearing (`null`) closes the item and sends one fixed host input that grants no repo or secret. Pressing Stop sets `noRestart` and withdraws open items.
**Evidence to check:**
- Test Raise `<= spend`, Raise `> spend` (verify fixed host input grants no secret), Clear, and Stop in `stop_at_target.test.ts` and browser preview.
**Scoring:**
- 1.0 — all four outcomes hold, fixed input grants nothing, and page removes `Not enforced yet` and shows `stopped at cost target`
- 0.5 — Raise and Stop work, but `<= spend` or grant isolation is untested
- 0.0 — Raise fails to resume, grants secrets, or Stop lets leads restart

## Regression check

- All existing durable-host tests pass, including S1 `provider_recovery` tests.
- `boundary.yaml` reflects all `cost_target/` edges.

## Out of scope — do not penalise

- One-turn overshoot while a turn is already in flight before check
- Rules files (`chief-orchestrator` slice 23)
