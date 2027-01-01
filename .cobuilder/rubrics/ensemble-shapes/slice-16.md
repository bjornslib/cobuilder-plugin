# Rubric: Slice 16 — A builder and a reviewer work as a pair

Feature: ensemble-shapes
Epic: ensemble-shapes/S5
Slice goal: In a live run, a reviewer on another model finds a planted fault, and the builder fixes it. They stop after two rounds.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Reviewer runs on a distinct model, read-only at a fixed commit [CRITICAL]
**Must be true:** The `builder-reviewer` shape launches a `builder` (`read-write`) and a `reviewer` on a different model (`access: "read"`, pinned commit, zero `GITHUB_TOKEN`).
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- builder_reviewer`.
- Inspect `team_file/builtin_shapes/builder-reviewer.yaml` and verify launch records show distinct models and `access: "read"` on the reviewer.
**Scoring:**
- 1.0 — distinct reviewer model, fixed commit, and read-only tokenless sandbox hold
- 0.5 — distinct model works, but reviewer fixed commit or token exclusion is untested
- 0.0 — reviewer shares builder's writable clone or holds a GitHub token

### C2 — Live run proves fault detection, fix, and 2-round stop [CRITICAL]
**Must be true:** `docs/plans/ensemble-shapes/live/slice-16-record.md` documents a real run where the reviewer catches a planted fault, the builder fixes it, and the review loop stops after at most `limits.review_rounds` (2) rounds without looping forever.
**Evidence to check:**
- Read `docs/plans/ensemble-shapes/live/slice-16-record.md` and `builder_reviewer.test.ts` (round-limit enforcement across restart).
- Run `grep -nE 'sk-[A-Za-z0-9_-]{16,}|nvapi-|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_|[0-9]{8,}:[A-Za-z0-9_-]{30,}|token=[0-9a-f]{16,}' docs/plans/ensemble-shapes/live/slice-16-record.md` and confirm zero matches.
**Scoring:**
- 1.0 — real live run proves fault catch, fix, 2-round cap, and zero secret leaks
- 0.5 — scripted round-cap passes, live record omits round count or post-fix verification
- 0.0 — no live record, reviewer misses planted fault, or loop exceeds 2 rounds

## Regression check

- All existing durable-host tests pass.
- `orchestrator_prompt.test.ts` passes after shape guidance additions.

## Out of scope — do not penalise

- Parallel fan-out merges (slice 17)
- Specialists board synthesis (slice 18)
