# Rubric: Slice 28 — A lead raises a blocker with one call

Feature: priority-dev-board
Epic: priority-dev-board/E8
Slice goal: One `raise_blocker` call opens a thread that wakes the named member. An unknown name returns the member list. A sub agent has no such tool.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat`

## Criteria

### C1 — One call raises a blocker [CRITICAL]
**Must be true:** `raise_blocker { to?, problem, tried, need }` opens one new thread in `blockers` that names the member `to`, or the orchestrator, and that member wakes.
**Evidence to check:**
- Run the bridge and wake tests.
**Scoring:**
- 1.0 — both targets tested
- 0.5 — one target
- 0.0 — no thread or no wake

### C2 — Bad calls change nothing
**Must be true:** An unknown name writes nothing and returns the member list. The rate limit of board calls applies. A host restart posts it at most once.
**Evidence to check:**
- Run the tests.
**Scoring:**
- 1.0 — three cases tested
- 0.5 — some
- 0.0 — a bad call writes

### C3 — No sub agent has the tool [CRITICAL]
**Must be true:** In print mode the tool is not registered, and it sets no prompt snippet.
**Evidence to check:**
- Run the extension tests.
**Scoring:**
- 1.0 — tested
- 0.5 — holds untested
- 0.0 — a sub agent sees it

### C4 — The prompt names it
**Must be true:** `team_lead.md` names the tool and when to use it, and the orchestrator prompt states how to answer a blocker.
**Evidence to check:**
- Read both, and run the tool-name test.
**Scoring:**
- 1.0 — both
- 0.5 — one
- 0.0 — neither

### C5 — The live run shows it [CRITICAL]
**Must be true:** A live lead makes one `raise_blocker` call, and the named member gets it.
**Evidence to check:**
- Read docs/plans/priority-dev-board/live-e8/slice-28-record.md: the command, the output, and the times of the run.
- Check that no key, token, or secret value is in the record.
**Scoring:**
- 1.0 — the record holds output of a real run that shows each part
- 0.5 — the record shows part of it, or states it with no output
- 0.0 — no record, or a run with a stand-in model

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- The wake of the raiser by a reply that does not name it (slice 29)
