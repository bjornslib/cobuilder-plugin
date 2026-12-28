# Rubric: Slice 27 — Each stop arrives at once

Feature: openrig-borrowings
Epic: openrig-borrowings/E9
Slice goal: The last response of a team lead reaches the orchestrator and the page at its stop. The reading follows. A late or failed reading loses nothing and holds no message.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — A stop needs no reading [CRITICAL]
**Must be true:** With a reader that hangs, fails, or prints no JSON, the orchestrator still gets one input with the full last response, and the page shows it.
**Evidence to check:**
- Run the `stop_first` test. Use a reader that never answers, and check that the input arrives before it ends.
- Read the input. It names the lead and states `not read` with the cause when the reader failed.
**Scoring:**
- 1.0 — each of the three readers gives one input and one page entry
- 0.5 — a failed reader works, but a hanging one delays the stop
- 0.0 — a stop is lost, or it waits for the reader

### C2 — One stop gives one input, and a late reading is kept [CRITICAL]
**Must be true:** A late reading starts no turn. It goes with the next input about that lead, and the page shows it at once. A reading that follows an unread stop is not dropped as a repeat.
**Evidence to check:**
- Stop, let the reading end late, then send the next input. Count the turns.
- Kill the host between the stop and the reading, then restart it.
**Scoring:**
- 1.0 — one turn for the stop, the late reading arrives, and a restart repeats no input
- 0.5 — the late reading arrives, but the restart is not tested
- 0.0 — a second turn starts, or the late reading is lost

### C3 — A late or failed reading holds no message [CRITICAL]
**Must be true:** A board wake to a lead goes out while its reading runs, and after its reading failed, with no press. A lead whose reading says that it waits on the engineer still needs a press.
**Evidence to check:**
- Run the `lead_waits` tests with a running read, a failed read, and `needs_human` true.
**Scoring:**
- 1.0 — the first two send, and the third asks
- 0.5 — the failed read sends, but the running read still holds
- 0.0 — a failed read opens an item, or a waiting lead gets a wake with no press

### C4 — The reading has no total time limit
**Must be true:** No timer ends a whole reading. The sleep rule of the studio works as before, and a hanging reader does not keep the studio awake without end.
**Evidence to check:**
- Read how the host runs `priority read`. Run the `keep_awake` tests with a hanging reader.
**Scoring:**
- 1.0 — both hold and are tested
- 0.5 — no total limit, but the hanging reader is not tested against sleep
- 0.0 — a total limit is still there

## Regression check

- All tests that passed before this slice still pass, apart from the assertions that the changed rule replaces.
- No reader or model text enters the orchestrator outside a quoted block, and each vault value is redacted.

## Out of scope — do not penalise

- The steer tool still asks for a reading (slice 28)
- The speed and the size limit of the reading (slice 31)
