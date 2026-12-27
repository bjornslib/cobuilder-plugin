# Rubric: Slice 18 — A stuck co-orchestrator gets one follow-up

Feature: chief-orchestrator
Epic: chief-orchestrator/C5
Slice goal: At its next check it gets one fixed message. Still stuck at the check after, you get one item. A studio stop alone makes none stuck.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — A follow-up is fixed text that grants nothing [CRITICAL]
**Must be true:** The input says `Your goal is open and nothing runs. State what blocks it, or go on.` It is not your input.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- follow_up_timer`.
- Read the input, its entry kind, and its request id `follow-up:<orchestratorId>:<lastActivityAt>`.
- In the turn that answers it, start a lead that names a card secret.
**Scoring:**
- 1.0 — the text and id match, and the start waits on a press
- 0.5 — the text is right, but the grant case is not tested
- 0.0 — the follow-up gives a name, or counts as your input

### C2 — One stuck period gets one follow-up, then one item [CRITICAL]
**Must be true:** At the next check, one input goes. Still stuck at the check after, one item of kind `stuck` opens. Activity clears the mark.
**Evidence to check:**
- Move the fake clock over five checks with no activity, and count inputs and items.
- Restart the host after the follow-up, and move the clock again. Then add activity and let it get stuck again.
**Scoring:**
- 1.0 — one input and one item for each period, also after a restart
- 0.5 — the normal case works, but a restart repeats an input or item
- 0.0 — follow-ups repeat, or no item opens

### C3 — Nothing that runs or waits is stuck
**Must be true:** A run, a running lead, an open item, or a cost stop blocks a follow-up. The first hour of a host also blocks it.
**Evidence to check:**
- Test each of the five facts alone with the check function and the timer.
**Scoring:**
- 1.0 — all five give no follow-up and no item
- 0.5 — one fact is not tested
- 0.0 — a studio stop alone makes a goal stuck, or a running lead is nudged

### C4 — The item reaches you with its owner and two actions
**Must be true:** The `stuck` item is in Decide with the name of the co-orchestrator. Answer sends your words to it. Dismiss sends nothing.
**Evidence to check:**
- Serve the real web page from a fake host with one stuck goal.
- Browser check with the ChromeDevTools MCP tools: answer one item, dismiss a second, and read the console messages.
- Read the closing reasons. Then move the clock over two checks after Dismiss.
**Scoring:**
- 1.0 — both actions work, the reasons are `answered` and `denied`, and Dismiss brings no new input or item
- 0.5 — the item shows, but one action or the after-Dismiss case is wrong
- 0.0 — no item shows

### C5 — The timer does not hold the studio awake
**Must be true:** A waiting next check adds no sleep sign. A follow-up turn counts as work.
**Evidence to check:**
- Run the sleep sign test with one future check, then during the follow-up turn.
**Scoring:**
- 1.0 — both hold
- 0.5 — one is not tested
- 0.0 — the timer keeps the studio awake

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `stuck_follow_up/`, `attention_notification/attention_item.ts`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- A rule that turns follow-ups off (slice 23)
- The silent stop of one team lead (openrig-borrowings slice 24)
- The cost stop itself (slice 21)
