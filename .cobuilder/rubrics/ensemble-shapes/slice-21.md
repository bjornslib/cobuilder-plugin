# Rubric: Slice 21 — The chief combines two ensembles

Feature: ensemble-shapes
Epic: ensemble-shapes/S6
Slice goal: In a live run, two ensembles message each other, a named team lead merges the code, and the chief gives you one result.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Two ensembles message each other and a named lead merges their code [CRITICAL]
**Must be true:** Two co-orchestrator ensembles work on related parts, exchange messages across ensembles (`board_post` from `chief-orchestrator` C2), and a single team lead named by the chief (or designated orchestrator) pulls and merges both ensemble branches while the host never merges.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- swarm_combine`.
- Verify cross-ensemble board messages, branch commits on both ensembles, named merge lead executing `git merge`, and zero host-driven merges.
**Scoring:**
- 1.0 — cross-ensemble messaging, named-lead merge, and zero host merges all hold and pass tests
- 0.5 — merge works, but cross-ensemble board exchange lacks direct verification
- 0.0 — ensembles cannot message each other, or host merges branches directly

### C2 — Live run proves two-ensemble merge and single chief result with zero secret leaks [CRITICAL]
**Must be true:** `docs/plans/ensemble-shapes/live/slice-21-record.md` records a live studio run of two ensembles messaging each other, merging through a named team lead, passing tests on the merged code, and delivering one combined answer from the chief to the engineer with no leaked secrets.
**Evidence to check:**
- Read `docs/plans/ensemble-shapes/live/slice-21-record.md` for ensemble ids, board message proof, merge commit SHA, test pass output, and final chief answer.
- Run `grep -nE 'sk-[A-Za-z0-9_-]{16,}|nvapi-|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_|[0-9]{8,}:[A-Za-z0-9_-]{30,}|token=[0-9a-f]{16,}' docs/plans/ensemble-shapes/live/slice-21-record.md` and confirm zero matches.
**Scoring:**
- 1.0 — live record shows real cross-ensemble messages, merged code with passing tests, one chief result, and zero secret leaks
- 0.5 — live merge works, but cross-ensemble message log or final chief summary is incomplete
- 0.0 — no live record, merged code fails tests, or secrets appear in the record

## Regression check

- Full `priority-dev-durable-host` test suite passes after slice 21.
- All 21 slices of `ensemble-shapes` remain green.

## Out of scope — do not penalise

- `chief-orchestrator` epics C4 to C7 (built after S6 per build order)
