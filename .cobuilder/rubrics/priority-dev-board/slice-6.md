# Rubric: Slice 6 — An orchestrator post passes the gate

Feature: priority-dev-board
Epic: priority-dev-board/E2
Slice goal: With the answer switch on, a post appears. With it off, an attention item holds the post and nothing appears.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core`

## Criteria

### C1 — No post skips the gate [CRITICAL]
**Must be true:** Every `board_post` is decided by `evaluate`; ASK and DENY save nothing on the board.
**Evidence to check:**
- Run the tests with the switch on and off and with a DENY rule; read the code for another write path.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one verdict is untested
- 0.0 — does not hold, or no real Board and Durable

### C2 — The switch controls it, other steers unchanged [CRITICAL]
**Must be true:** Switch on posts, switch off holds; `continue`, `reply`, and other kinds decide as before; a policy file without `board-post` gets it and keeps every other rule.
**Evidence to check:**
- Run core and durable tests; open an old policy file.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — the old file case is missing
- 0.0 — does not hold, or no real Board and Durable

### C3 — The post is right
**Must be true:** Author `/root`, the text, the thread and `agents_to_notify` are as asked; 8001 characters are refused; a vault value is redacted before it is saved.
**Evidence to check:**
- Run the tests and read the saved post.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one of these is missing
- 0.0 — does not hold, or no real Board and Durable

### C4 — The host copies of the core match
**Must be true:** `hosts/pi/core` and `hosts/claude-code/core` equal the core.
**Evidence to check:**
- Run the vendored copy tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — -
- 0.0 — does not hold, or no real Board and Durable

## Regression check

- All tests that passed before this slice must still pass, in `hosts/durable` and `core`, and the vendored copy tests.
- No change under `priority-dev/probes/`.

## Out of scope — do not penalise

- The Allow press: slice 7
- Restart behaviour: slice 8
- Seats and wake rules
