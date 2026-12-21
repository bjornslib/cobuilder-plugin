# Rubric: Slice 4 — Each interrupted call is reported

Feature: priority-dev-board
Epic: priority-dev-board/E1
Slice goal: After a kill, the orchestrator and the restarted team lead each get the outcome of the call.
Test command: `cd priority-dev && npm test --workspace probes/board_seat`

## Criteria

### C1 — The orchestrator learns the outcome [CRITICAL]
**Must be true:** With no new post, the orchestrator gets one `board-pending` input for each lead that names each interrupted call. A kill before the send delays it to the next start. A further restart sends no copy.
**Evidence to check:**
- Run the kill points before and after the send. Read the orchestrator inputs after each start.
**Scoring:**
- 1.0 — both points and the further restart hold
- 0.5 — one point holds
- 0.0 — no input, or an endless repeat

### C2 — The restarted lead learns the outcome [CRITICAL]
**Must be true:** The next board call of the lead with the same id runs, keeps its own result, and also holds the outcome with the first request id. The call after it does not.
**Evidence to check:**
- Run the case and read both results.
**Scoring:**
- 1.0 — all parts hold
- 0.5 — the outcome comes, and a later call repeats it
- 0.0 — the outcome replaces the result, or it is lost

### C3 — Repeats stay inside the stated bound
**Must be true:** A kill before the response still delivers the notice. A kill after the response and before the mark shows it once more, then not again. A kill between the orchestrator send and its mark gives at most one more input.
**Evidence to check:**
- Run the three kill points.
**Scoring:**
- 1.0 — all three hold
- 0.5 — two hold
- 0.0 — one or none

### C4 — Queued and running calls are told apart
**Must be true:** A queued call reads `not run: the host restarted`, and a running call reads `outcome unknown: the host restarted during the call`, on both paths. The two store marks never reach a lead.
**Evidence to check:**
- Read the results and the inputs of a run with one running and one queued call.
**Scoring:**
- 1.0 — texts right on both paths, and no mark is visible
- 0.5 — one path is right
- 0.0 — texts are swapped or missing

### C5 — The record gives a clear verdict
**Must be true:** `spike-record.md` lists each question of the E1 outcome in `goal.json` with a pass, a fail, or a not known, and the changes that E2 to E7 need.
**Evidence to check:**
- Compare the list with the E1 outcome, line by line.
**Scoring:**
- 1.0 — no question is missing, and each verdict matches its output
- 0.5 — one question is missing
- 0.0 — more are missing, or a fail is shown as a pass

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: `priority-dev/probes/board_seat/`, `priority-dev/package.json`, and the lock file. No file under `priority-dev/hosts/` or `priority-dev/core/` changes.

## Out of scope — do not penalise

- The wake rules for new posts: E4 and E5
- The real host and its real store: E3 and E4
