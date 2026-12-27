# Rubric: Slice 31 — A role prompt reaches a lead and no sub agent

Feature: priority-dev-board
Epic: priority-dev-board/E8
Slice goal: A record of a live sandboxed lead shows how it gets its role text, that no sub agent gets it, and that it holds after a restart.
Test command: `cd priority-dev && npm test --workspace hosts/durable --workspace core --workspace probes/board_seat`

## Criteria

### C1 — A live lead gets the role text [CRITICAL]
**Must be true:** The record shows how a live sandboxed team lead gets a role text, and that the lead acts on it.
**Evidence to check:**
- Read docs/plans/priority-dev-board/live-e8/slice-31-record.md.
**Scoring:**
- 1.0 — shown with session output
- 0.5 — stated with no output
- 0.0 — not shown

### C2 — No sub agent gets it [CRITICAL]
**Must be true:** A general-purpose sub agent of that lead, whose type appends the parent prompt, holds no role text.
**Evidence to check:**
- Read the record: the prompt or the answer of the sub agent.
**Scoring:**
- 1.0 — shown with output
- 0.5 — stated only
- 0.0 — a sub agent holds the text

### C3 — It holds after a restart and a compaction
**Must be true:** The record shows the role text after a restart of the lead and after a compaction.
**Evidence to check:**
- Read the record.
**Scoring:**
- 1.0 — both shown
- 0.5 — one shown
- 0.0 — neither

### C4 — The reader does not hold a lead that waits on a teammate [CRITICAL]
**Must be true:** The real `priority read`, with the production reader model, on at least five stops in which a lead waits on a named teammate, gives `needs_human` false for each. A case that fails is reported to the engineer and no rule changes without him.
**Evidence to check:**
- Read the record: each stop text and each reader output.
**Scoring:**
- 1.0 — five or more real outputs, all false, or the failures reported
- 0.5 — fewer than five, or a stand-in
- 0.0 — not measured

### C5 — The other way is compared
**Must be true:** The record states what replacing the prompt of Pi and removing it in sub agents would cost.
**Evidence to check:**
- Read the record.
**Scoring:**
- 1.0 — a comparison from code or a run
- 0.5 — one sentence
- 0.0 — none

## Regression check

- All tests that passed before this slice must still pass.

## Out of scope — do not penalise

- The final prompt text (slice 26)
- raise_blocker (slice 28)
