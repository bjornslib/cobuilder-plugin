# Rubric: Slice 11 — A sub agent gets no board tool

Feature: priority-dev-board
Epic: priority-dev-board/E3
Slice goal: A live team lead uses `board` through the real host. Its sub agent has no `board` tool.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat`

## Criteria

### C1 — A sub agent has no board tool [CRITICAL]
**Must be true:** A sub agent of a team lead is not offered `board`, and no board text reaches it through the tool.
**Evidence to check:**
- Offline test of the extension with the mark the probe found, and the live log.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — offline only
- 0.0 — does not hold, or a fake board or store

### C2 — The team lead keeps it [CRITICAL]
**Must be true:** The team lead is offered `board` and its calls succeed through the real host.
**Evidence to check:**
- The live log: a post by the lead on the board of the host.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — the live call is missing
- 0.0 — does not hold, or a fake board or store

### C3 — The live proof is honest
**Must be true:** The record quotes real log lines, names the model, and holds no key.
**Evidence to check:**
- Read the record and grep the log.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — a claim without a line
- 0.0 — does not hold, or a fake board or store

## Regression check

- All tests that passed before this slice must still pass.
- The probe under `priority-dev/probes/` is not imported by product code.

## Out of scope — do not penalise

- Restart: slice 12
- Wake rules: E4 and E5
