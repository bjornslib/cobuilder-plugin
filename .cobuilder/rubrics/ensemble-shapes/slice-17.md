# Rubric: Slice 17 — Several team leads split a goal

Feature: ensemble-shapes
Epic: ensemble-shapes/S5
Slice goal: In a live run, two or more team leads finish independent parts. The team lead that the orchestrator named merges them, and the tests pass.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Parallel team leads complete parts and only the named lead merges [CRITICAL]
**Must be true:** In `fan-out` shape, two or more team leads work in parallel (`own` workspaces, `pl/<childId>` branches) and finish independent parts. Only the team lead named as `combine` by the orchestrator merges their branches (`git merge`) while the host never merges.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- fan_out`.
- Verify `combineLead` is recorded and receives the branch/behind notices to merge the parallel branches.
**Scoring:**
- 1.0 — parallel leads run independently, named `combineLead` merges all parts, and host runs zero merges
- 0.5 — parallel leads run, but merge lead assignment or behind-notice delivery lacks a test
- 0.0 — leads overwrite one branch, host runs `git merge`, or parts do not merge

### C2 — Live run proves combined work passes tests with zero secret leaks [CRITICAL]
**Must be true:** `docs/plans/ensemble-shapes/live/slice-17-record.md` records a live `fan-out` run where two or more real leads finish parts, the named lead merges them, the test suite passes on the merged branch, and no secret leaks appear in the record.
**Evidence to check:**
- Read `docs/plans/ensemble-shapes/live/slice-17-record.md` for both branch SHAs, merge commit SHA, and test output.
- Run `grep -nE 'sk-[A-Za-z0-9_-]{16,}|nvapi-|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_|[0-9]{8,}:[A-Za-z0-9_-]{30,}|token=[0-9a-f]{16,}' docs/plans/ensemble-shapes/live/slice-17-record.md` and confirm zero matches.
**Scoring:**
- 1.0 — live record shows parallel parts, named lead merge, passing tests, and zero secret leaks
- 0.5 — merge shown, test output on merged result incomplete
- 0.0 — no live record, tests fail after merge, or secrets appear in the record

## Regression check

- All existing durable-host tests pass.
- S4 git push and behind-notice tests continue passing.

## Out of scope — do not penalise

- Cross-ensemble merging across separate orchestrators (slice 21)
- Specialists discussion synthesis (slice 18)
