# Rubric: Slice 33 — No fault leaves a lead thread stuck or silent

Feature: openrig-borrowings
Epic: openrig-borrowings/E10
Slice goal: A hung write holds no later steer. A stop that could not be read or posted shows in the thread. An unknown name opens no item that Allow cannot clear. The orchestrator hears once of a reading that a restart cut off.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`.

## Criteria

### C1 — A hung write holds no steer [CRITICAL]
**Must be true:** While a write to a lead thread never ends, a later steer still reaches the lead once, and the thread or the page says that the thread is behind.
**Evidence to check:**
- Run the steer tool while the post of an earlier stop hangs.
**Scoring:**
- 1.0 — the steer arrives once, and the engineer can see that the thread is behind
- 0.5 — the steer arrives, and nothing says so
- 0.0 — the steer waits for the write

### C2 — Each stop has an entry [CRITICAL]
**Must be true:** A stop that could not be read, and a stop delivered just before a host kill, each show once in the lead thread, with the cause or the response.
**Evidence to check:**
- Run the unreadable-stop cases, and kill the host between the delivery and the post.
**Scoring:**
- 1.0 — each shows once, also after a restart
- 0.5 — one of the two shows
- 0.0 — neither shows

### C3 — No item that cannot be cleared
**Must be true:** A steer to an unknown name gives the list of names and opens no item on which Allow can only fail.
**Evidence to check:**
- Steer a name that no lead has, then read the open items.
**Scoring:**
- 1.0 — no item, and the names are listed
- 0.5 — an item that Dismiss alone clears, and it says so
- 0.0 — an item that offers Allow

### C4 — A cut-off reading is told
**Must be true:** After a restart that cut off a reading, the orchestrator gets one record that says so, and it starts no turn.
**Evidence to check:**
- Restart the host while a reading runs, twice.
**Scoring:**
- 1.0 — one record, no turn
- 0.5 — a record at each restart
- 0.0 — nothing

## Regression check

- All tests that passed before this slice still pass.

## Out of scope — do not penalise

- The page time under load (slice 4)
- A stop that a killed host never delivered (slice 14)
