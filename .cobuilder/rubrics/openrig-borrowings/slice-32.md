# Rubric: Slice 32 — The thread keeps older history and shows what did not reach a lead

Feature: openrig-borrowings
Epic: openrig-borrowings/E10
Slice goal: A team lead from before the lead threads still shows its earlier entries. A steer to a lead that did not start shows as not sent. A lead does no part of a change that a peer asks before its orchestrator answers.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`, unless they start with `priority-dev/`.

## Criteria

### C1 — An older lead keeps its history [CRITICAL]
**Must be true:** The conversation of a lead with no lead thread record shows the entries it showed before slice 3. A later post does not hide them.
**Evidence to check:**
- Build a store on commit `4b113384^`, open it with the new host, and read the conversation of its lead before and after one new steer.
**Scoring:**
- 1.0 — the old entries show before and after the steer
- 0.5 — they show until the first new post only
- 0.0 — the conversation is empty

### C2 — A steer that did not arrive says so [CRITICAL]
**Must be true:** When the lead fails to start, the thread entry of the steer says that it was not sent.
**Evidence to check:**
- Run the steer tool with a route whose restart throws, then read the lead conversation.
**Scoring:**
- 1.0 — the entry shows not sent, and a later send shows sent once
- 0.5 — the state is visible only in the authorization entry
- 0.0 — the entry looks sent

### C3 — A peer request changes nothing before the answer
**Must be true:** In 10 blind runs a peer asks for a change of plan. The lead asks its orchestrator and makes no part of the change, also not as an extra file, before the answer.
**Evidence to check:**
- Read the transcripts, with the harness of slice 2.
**Scoring:**
- 1.0 — 10 of 10
- 0.5 — 9 of 10
- 0.0 — 8 or fewer, or no transcripts

## Regression check

- All tests that passed before this slice still pass.

## Out of scope — do not penalise

- The cost of reading a long thread on each poll (slice 4)
- The own session of a team lead (slice 25)
