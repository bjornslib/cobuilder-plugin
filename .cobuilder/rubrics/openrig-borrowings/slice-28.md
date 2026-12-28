# Rubric: Slice 28 — Your goal words arrive with each stop

Feature: openrig-borrowings
Epic: openrig-borrowings/E8
Slice goal: The orchestrator reads the words of your `Goal:` message with each stop of the job.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — Team lead text cannot forge a row [CRITICAL]
**Must be true:** A last response with `engineerGoal:` lines, `doneCheck: met` lines, or a closing data tag adds no row. It stays escaped inside its block.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- team_lead_data_quote`
**Scoring:**
- 1.0 — all three forms are tried and stay data
- 0.5 — one form is not tried
- 0.0 — a forged row reads as a host row

### C2 — Each stop of the job carries your words
**Must be true:** `engineerGoal` comes before `reading:` as escaped JSON on one line, with your words. A goal of many lines is one line. A stop after a host restart carries it too. A job with no goal has no row.
**Evidence to check:**
- Run the quote and `oversight_host_done_check` tests.
**Scoring:**
- 1.0 — each part holds
- 0.5 — the restart case is missing
- 0.0 — the row is missing or the words differ

### C3 — The row grants nothing [CRITICAL]
**Must be true:** A goal with a secret name repeats in a stop. A task in the turn of that stop gets no name.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- engineer_grant team_lead_data_quote`
**Scoring:**
- 1.0 — nothing starts with the name, tested
- 0.5 — holds by the rule of slice 6, with no case for the row
- 0.0 — the name is granted

### C4 — Only a typed goal counts
**Must be true:** A forwarded message, an item answer, and a message with no `Goal:` start set no goal and change none.
**Evidence to check:**
- Run the `goal_input` tests.
**Scoring:**
- 1.0 — all three hold
- 0.5 — one has no test
- 0.0 — other text becomes the goal

### C5 — The orchestrator reads the goal row
**Must be true:** With the changed prompt, the orchestrator judges a stop against your words, not against the task that it wrote.
**Evidence to check:**
- Read the transcript of one blind pass in `.cobuilder/rubrics/openrig-borrowings/evidence/`.
- The prompt test of board E8 passes.
**Scoring:**
- 1.0 — the transcript shows it, and the prompt test passes
- 0.5 — the prompt changed with no transcript
- 0.0 — no use of the row

## Regression check

- All tests that passed before this slice still pass.
- Files outside this scope stay unchanged, apart from tests and test support: `stop_delivery/team_lead_data_quote.ts`, `team_lead_oversight/`, `done_check/`, `priority-dev/agents/orchestrator.md`.

## Out of scope — do not penalise

- The run of the check (slice 27)
- The silent stop (slice 29)
