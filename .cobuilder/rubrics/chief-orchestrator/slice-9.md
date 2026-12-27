# Rubric: Slice 9 — A post reaches a team lead of another orchestrator

Feature: chief-orchestrator
Epic: chief-orchestrator/C2
Slice goal: The named team lead gets the fixed line and replies. A reply in its blocker thread wakes it. A waiting lead needs your press. The notice of a stopped lead goes to its owner.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — The gate of the owner decides the wake of a team lead [CRITICAL]
**Must be true:** The named lead gets only the fixed line `Read board thread <id>`, decided as `board-steer` with the state of its owner. A waiting lead needs your press.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- lead_waits`.
- Name a lead of another orchestrator that works, then one that waits on you. Read the sends of the fake route.
- Press Allow for the held one, and read which orchestrator gets the note. Let the poster call `steer_team_lead` on it.
**Scoring:**
- 1.0 — the line holds no post text, the waiting lead gets nothing before the press, and the poster cannot steer it
- 0.5 — the line arrives, but the waiting lead or the direct steer is not tested
- 0.0 — a waiting lead gets a send with no press, or the poster steers it

### C2 — A post and its reply stay inside the board rules [CRITICAL]
**Must be true:** The named lead replies on its own board and names `/root/<name>`. It writes on no other board, and the post gives it no name.
**Evidence to check:**
- Put `secret:NAME` in the post. Check the environment and the grant items.
- Make the lead reply with a `board_id` of the poster, and read both boards.
**Scoring:**
- 1.0 — no name is given, and the only reply is on the own board
- 0.5 — one of the two cases is not tested
- 0.0 — the lead gets a name from the post, or writes on a foreign board

### C3 — A reply wakes the right member once
**Must be true:** A reply of the lead wakes the orchestrator that it names. A reply of another orchestrator in a blocker thread wakes the raiser once.
**Evidence to check:**
- Run the lead reply case and the blocker case, then restart the host between post and wake.
- Run `team_lead_board/team_lead_members.test.ts`, and read the author names.
**Scoring:**
- 1.0 — each wake arrives once, also after the restart, and each author has its name
- 0.5 — the wakes work with no restart
- 0.0 — a reply wakes nobody or the wrong one

### C4 — The notice of a stopped lead goes to its owner
**Must be true:** A named lead with no process gets no steer. Only its owner gets one input with the request id `board-steer-dropped:<childId>:<threadId>:<messageId>`.
**Evidence to check:**
- Stop the lead, post, restart the host, post nothing, and count the inputs of each orchestrator.
**Scoring:**
- 1.0 — one input at the owner, none at the chief or the poster, and no start of the lead
- 0.5 — the input reaches the owner twice, or the restart is not tested
- 0.0 — the poster or the chief gets it, or the lead starts

### C5 — The live run shows it [CRITICAL]
**Must be true:** On one host, a post of another orchestrator reaches a real Pi team lead. Its reply wakes the poster once.
**Evidence to check:**
- Read `docs/plans/chief-orchestrator/live/slice-9-record.md`: the commands, the commit, the output, and the times of the run.
- Run `grep -nE '(ghp_|github_pat_|sk-|nvapi-|Bearer |[0-9]{8,10}:[A-Za-z0-9_-]{35})'` on the record. It finds nothing.
**Scoring:**
- 1.0 — real output shows each part, and no key, token, or secret value is in the record
- 0.5 — the record shows part of it, or states it with no output
- 0.0 — no record, a run with a stand-in model, or a secret value in the record

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `board_wake/`, `steer_gate/steer_gate.ts`, `team_lead_board/members.ts`, `team_lead_board/author_names.ts`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- The wake cap (slice 10)
- A steer of a team lead by a foreign orchestrator, which no slice adds
- The restart of a stopped lead by its owner (openrig-borrowings slice 8)
