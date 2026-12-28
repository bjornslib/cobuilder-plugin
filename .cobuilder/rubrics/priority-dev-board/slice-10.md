# Rubric: Slice 10 — A team lead process is answered over its pipe

Feature: priority-dev-board
Epic: priority-dev-board/E3
Slice goal: A board dialog of a team lead process gets the result of its call. The lead starts with the extension in its agent folder.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat`

## Criteria

### C1 — A dialog is answered [CRITICAL]
**Must be true:** A `priority-board` editor request of a team lead process gets an `extension_ui_response` with the result of that lead call; `lead_reported` is set only after the write.
**Evidence to check:**
- Run the route tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — answer checked, mark not
- 0.0 — does not hold, or a fake board or store

### C2 — Other requests are safe [CRITICAL]
**Must be true:** An editor dialog with another title or bad prefill gets `ok: false` and reaches no seat; other events are ignored; a route with no board answers `ok: false`.
**Evidence to check:**
- Run the tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one case missing
- 0.0 — does not hold, or a fake board or store

### C3 — The sandbox gains nothing [CRITICAL]
**Must be true:** The launch has the same binds, variables and network flags as before; only the extension file is added inside the agent folder, also after a restart of the lead.
**Evidence to check:**
- Compare argv in the tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — argv not compared
- 0.0 — does not hold, or a fake board or store

### C4 — Stops and steers still work
**Must be true:** The existing route behaviour is unchanged, also with a dialog open.
**Evidence to check:**
- Run the route tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — -
- 0.0 — does not hold, or a fake board or store

## Regression check

- All tests that passed before this slice must still pass.
- The probe under `priority-dev/probes/` is not imported by product code.

## Out of scope — do not penalise

- Seats and checks: slice 9
- Sub agents: slice 11
- The live run: slice 11
