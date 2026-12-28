# Rubric: Slice 5 — The orchestrator reads the board and cannot write through it

Feature: priority-dev-board
Epic: priority-dev-board/E2
Slice goal: Its own board tool reads threads on the live host. Each write through that tool is refused and changes nothing.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core`

## Criteria

### C1 — Reads work on the live host [CRITICAL]
**Must be true:** The orchestrator of `startOversightHost` reads a thread with its own board tool.
**Evidence to check:**
- Run the tests; check they use `startOversightHost`, real Board 0.13.0 and a scripted model.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — proven only on a test host
- 0.0 — does not hold, or no real Board and Durable

### C2 — Writes are refused [CRITICAL]
**Must be true:** `post`, `reply`, `set_status`, `create_channel`, `attach`, `detach` change nothing, and the text names `board_post`.
**Evidence to check:**
- Run the refusal tests and read the board state after each.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one action is untested or only the text is checked
- 0.0 — does not hold, or no real Board and Durable

### C3 — Subscribe stays on itself
**Must be true:** `subscribe` and `unsubscribe` with another `target_agent` are refused; without one or with its own address they work.
**Evidence to check:**
- Run the tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — only one of the two
- 0.0 — does not hold, or no real Board and Durable

### C4 — An existing store gets the tool
**Must be true:** A store made by the host before this slice has the board tool after a restart, and keeps its conversation.
**Evidence to check:**
- Read the test; it must create the store without the board first.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — only a fresh store is tested
- 0.0 — does not hold, or no real Board and Durable

## Regression check

- All tests that passed before this slice must still pass, in `hosts/durable` and `core`, and the vendored copy tests.
- No change under `priority-dev/probes/`.

## Out of scope — do not penalise

- `board_post`: slice 6
- Seats and team leads: E3
- Wake rules: E4 and E5
