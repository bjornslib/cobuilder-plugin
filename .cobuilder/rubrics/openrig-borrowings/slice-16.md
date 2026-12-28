# Rubric: Slice 16 — The live restart report

Feature: openrig-borrowings
Epic: openrig-borrowings/E3
Slice goal: A report from the studio shows a host restart, and a studio stop and start, with a team lead in a run. It states the model, the number of processes, what was lost, and whether the Pi packages are still there.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

This slice is a measurement. Score how complete and true the report is, not how good the numbers are.

The report and its run output are in `docs/plans/openrig-borrowings/live/slice-16-record.md`.

## Criteria

### C1 — A host restart with a team lead in a run [CRITICAL]
**Must be true:** A real team lead is in a run when the host restarts. The record shows the model and the marked process count, before and after. It shows what was lost.
**Evidence to check:**
- Read `docs/plans/openrig-borrowings/live/slice-16-record.md`: the commands, the output, and the times.
**Scoring:**
- 1.0 — each figure has its command output
- 0.5 — a figure is stated with no output
- 0.0 — no record, no run in progress, or a run with a stand-in model

### C2 — A studio stop and start with a team lead in a run [CRITICAL]
**Must be true:** The record shows the same figures for a real studio stop. It states whether the restarted team lead still has its Pi packages.
**Evidence to check:**
- Read the record. Find the stop, the start, and the package listing.
**Scoring:**
- 1.0 — each figure and the packages have output
- 0.5 — a host restart is shown in place of one part of the stop
- 0.0 — no studio stop, or a run with a stand-in model

### C3 — Each restarted team lead takes a steer
**Must be true:** After each restart, a steer starts the team lead on its own session and model. The record shows the delivery, or why it failed.
**Evidence to check:**
- Read the record for the session file path, the model, and the steer line, before and after.
**Scoring:**
- 1.0 — shown for both restarts
- 0.5 — shown for one
- 0.0 — not measured

### C4 — A figure that is missing has a reason
**Must be true:** The report gives each figure of the slice goal, or says why it could not. It states each fault that the run found.
**Evidence to check:**
- Read the report beside its run output. No claim lacks a source line.
- The report names the commit that ran. `git merge-base --is-ancestor <commit> HEAD` succeeds.
**Scoring:**
- 1.0 — complete, and each claim matches the output
- 0.5 — one figure or the commit is missing with no reason
- 0.0 — a claim that the output does not support

### C5 — No secret is in the record [CRITICAL]
**Must be true:** The record holds no key, token, or secret value.
**Evidence to check:**
- `grep -nE 'sk-[A-Za-z0-9_-]{16,}|nvapi-|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_|[0-9]{8,}:[A-Za-z0-9_-]{30,}|token=[0-9a-f]{16,}' docs/plans/openrig-borrowings/live/slice-16-record.md` prints nothing.
- Read any environment listing in the record.
**Scoring:**
- 1.0 — no value
- 0.0 — a value in the record

## Regression check

- All tests that passed before this slice still pass.
- No product code changes in this slice.

## Out of scope — do not penalise

- A fix for a fault that the report finds
- A link drop through pi-env
- The model keys question of slice 8
