# Rubric: Slice 21 — A scenario proves a peer thread

Feature: priority-dev-board
Epic: priority-dev-board/E7
Slice goal: Two team leads exchange a blocker and a reply in one thread, and a scenario repeats the live run.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core`

## Criteria

### C1 — The check passes only for a reply from another team lead [CRITICAL]
**Must be true:** `peerReply` passes when a board result shows a root post by one lead and a reply with the marker by another. It fails for a reply by the same lead, a reply by `/root`, a missing marker, and an unreadable result.
**Evidence to check:**
- Run the check tests.
**Scoring:**
- 1.0 — holds, proven by tests that can fail
- 0.5 — one failing case passes
- 0.0 — does not hold

### C2 — A live run of the scenario passed [CRITICAL]
**Must be true:** The live record of the scenario run shows two team leads on `repo:bjornslib/priority-dev-scratch`, one thread with a blocker and a reply from the other lead, and each check ok.
**Evidence to check:**
- Read `docs/plans/priority-dev-board/live-e7/record.md` and the files that it names. Compare them with each other.
**Scoring:**
- 1.0 — the files show it
- 0.5 — the run passed, but the files do not show one claim
- 0.0 — no passing live run

### C3 — The vault folder is a setting
**Must be true:** With `PRIORITY_VAULT_DIR` set, the runner reads the key beside it and starts the host with it. Unset, nothing changes.
**Evidence to check:**
- Run the tests.
**Scoring:**
- 1.0 — holds, proven by a test that can fail
- 0.5 — holds, with no test
- 0.0 — does not hold

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- Board-first prompts: E8
- The board view: E6
