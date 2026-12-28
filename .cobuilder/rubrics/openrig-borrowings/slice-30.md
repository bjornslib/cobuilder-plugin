# Rubric: Slice 30 — No count limits a message

Feature: openrig-borrowings
Epic: openrig-borrowings/E9
Slice goal: No count or length of our own stops a message. A busy agent gets every waiting message together in its next turn. 10,000 messages in an hour all arrive.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`, unless they start with `priority-dev/`.

## Criteria

### C1 — The limits are gone [CRITICAL]
**Must be true:** No code limits the orchestrator wakes of a day, the board steers of an hour, the board calls of a minute, or the characters of a steer or a post. The host and its core copies agree.
**Evidence to check:**
- Search the host, the core, the extension, and the prompts for each old limit and its message.
- Send 51 wakes in a day, 11 board steers in an hour, 31 calls in a minute, and a steer and a post of 20,000 characters.
**Scoring:**
- 1.0 — each one arrives whole, and no limit is left
- 0.5 — each one arrives, but an unused limit or its message is still there
- 0.0 — any of them is refused, cut, or dropped

### C2 — Waiting messages join and none is lost [CRITICAL]
**Must be true:** Messages that arrive while an agent is busy reach it in one next turn, in order. A host kill loses none and repeats none that the agent already got.
**Evidence to check:**
- Run the `many_messages` test with 500 posts during one turn of an orchestrator, and of a lead. Count the turns and the posts.
- Kill the host in the middle and restart it.
**Scoring:**
- 1.0 — one next turn holds all of them, and the kill case holds
- 0.5 — none is lost, but they take more than one turn, or the kill case is not tested
- 0.0 — a post is lost, or each post starts a turn

### C3 — 10,000 messages in an hour [CRITICAL]
**Must be true:** With one orchestrator, five leads, and a scripted model, 10,000 posts at an even rate over at most one hour all arrive once. The page answers in less than 2 seconds all the time. The record states the figures.
**Evidence to check:**
- Read `docs/plans/openrig-borrowings/live/slice-30-record.md`: posts, losses, longest wait, page time, store size, load, and the machine.
- Run a shorter part of the load again, and compare.
**Scoring:**
- 1.0 — none lost, the page time holds, and the figures repeat
- 0.5 — none lost, but the page is slower at times
- 0.0 — a loss, a failed call, or no record

### C4 — A queued call does not time out
**Must be true:** The time of a board call starts when it runs. A call that waits longer than that time in the queue still works.
**Evidence to check:**
- Queue calls behind one that takes most of the time limit.
**Scoring:**
- 1.0 — all succeed, and a call that hangs still ends
- 0.5 — they succeed, but the hanging call is not tested
- 0.0 — a queued call fails for its wait

## Regression check

- All tests that passed before this slice still pass, apart from the cap tests, which go.
- A run still ends after 5 identical refused calls in a row.

## Out of scope — do not penalise

- The cost of an exchange without end (cost target, `chief-orchestrator`)
- The limits of Telegram and of a model
- The number of co-orchestrators (`chief-orchestrator`)
