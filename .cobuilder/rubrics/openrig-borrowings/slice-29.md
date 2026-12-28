# Rubric: Slice 29 — You read the whole exchange in one thread

Feature: openrig-borrowings
Epic: openrig-borrowings/E9
Slice goal: The page shows the lead thread of each team lead: each message, report, and stop, in order, with its author. You can test the orchestrator again on your server.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — The thread is complete and in order [CRITICAL]
**Must be true:** The conversation of a lead shows each steer, each report, and the last response of each stop, once and in order. Each one names its author. A stop shows whether its reading runs, is done, or failed with a cause.
**Evidence to check:**
- Run the `conversation_entries` tests, also with a held steer that you allowed and one that you denied.
- Browser check on the real page: open a lead, take a snapshot, and read the console messages.
**Scoring:**
- 1.0 — each kind shows once, with its author, and the console has no error
- 0.5 — the messages show, but a stop or its reading state is missing
- 0.0 — a steer is missing, doubled, or shown with the wrong author

### C2 — The thread updates while the lead works
**Must be true:** A progress post of a lead shows on the open page with no reload, and it starts no turn of the orchestrator.
**Evidence to check:**
- Post from a fake lead during a turn, with the page open. Count the turns.
**Scoring:**
- 1.0 — it shows, and no turn starts
- 0.5 — it shows only after a reload
- 0.0 — it never shows, or it wakes the orchestrator

### C3 — No secret and no markup reaches the page [CRITICAL]
**Must be true:** Each vault value is redacted, and post text shows as text only.
**Evidence to check:**
- Post a vault value and an HTML script from a lead. Read the response and the page.
**Scoring:**
- 1.0 — both are safe on each path
- 0.5 — one of the two is not tested
- 0.0 — a value or a script gets through

### C4 — The live test works on the server [CRITICAL]
**Must be true:** On the real host with real models, the scene of 2026-12-28 works. A lead stops, its reading fails, you ask for one more step, and the lead does it. You press nothing.
**Evidence to check:**
- Read `docs/plans/openrig-borrowings/live/slice-29-record.md`. It holds the time of each step, the thread, and the models. It holds no key or secret.
**Scoring:**
- 1.0 — the record shows the whole scene with no press
- 0.5 — it works, but the reading did not fail in the run
- 0.0 — the lead does not get the message, or no record exists

## Regression check

- All tests that passed before this slice still pass.
- The Board tab and the conversation of the orchestrator show what they showed before.

## Out of scope — do not penalise

- The tool calls and results of a team lead (slice 20)
- A direct chat between you and a team lead
