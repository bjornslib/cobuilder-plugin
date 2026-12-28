# Rubric: Slice 9 — A team lead's board call runs in its own seat

Feature: priority-dev-board
Epic: priority-dev-board/E3
Slice goal: The host runs a lead's call under the lead's name. The orchestrator reads the post. Refused calls change nothing.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat`

## Criteria

### C1 — A call runs under the lead name [CRITICAL]
**Must be true:** On `startOversightHost`, a call for a team lead posts under that lead seat, two leads have two authors, and the orchestrator reads the post with its own tool. No model provider is called for a seat.
**Evidence to check:**
- Run the tests; read them for real Board and Durable.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — proven outside the live host
- 0.0 — does not hold, or a fake board or store

### C2 — Unsafe calls are refused [CRITICAL]
**Must be true:** Each refused action, a `board_id`, a foreign `target_agent`, and 8001 characters change nothing. The 31st call in a minute is refused.
**Evidence to check:**
- Run the refusal tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one case is missing
- 0.0 — does not hold, or a fake board or store

### C3 — Only the orchestrator is read-only [CRITICAL]
**Must be true:** Seats post and reply; the orchestrator board tool still refuses its writes.
**Evidence to check:**
- Run both.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one side untested
- 0.0 — does not hold, or a fake board or store

### C4 — Results are safe data
**Must be true:** A result is one quoted block with `<` and `>` escaped, and a vault value is redacted before it is saved.
**Evidence to check:**
- Run the tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — one of the two
- 0.0 — does not hold, or a fake board or store

### C5 — A seat is reused
**Must be true:** The same team lead id keeps its seat and author after the host reopens the store.
**Evidence to check:**
- Run the test.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — only within one run
- 0.0 — does not hold, or a fake board or store

## Regression check

- All tests that passed before this slice must still pass.
- The probe under `priority-dev/probes/` is not imported by product code.

## Out of scope — do not penalise

- The route and the launch: slice 10
- Sub agents: slice 11
- Call states, restart, unread counts across restart: slice 12
