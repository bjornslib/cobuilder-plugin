# Rubric: Slice 8 — Orchestrators post to each other and each wakes once

Feature: chief-orchestrator
Epic: chief-orchestrator/C2
Slice goal: In a live run, a post each way wakes its target once, also after a host kill. A post with `secret:NAME` starts no team lead with it.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — The new write targets give no team lead a write right [CRITICAL]
**Must be true:** A grant on another board serves orchestrators only. A team lead cannot name a `board_id` or `to`, and writes on its own board only.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- board_targets`.
- Make a team lead bridge call with a `board_id` of another family, then with `to`, then a reply in a foreign thread.
- Read every board after each call, and the member records of each family.
**Scoring:**
- 1.0 — nothing is written on a foreign board, and no seat gets a grant
- 0.5 — `board_id` is blocked, but a foreign thread reply or the grant records are not tested
- 0.0 — a team lead writes on another board

### C2 — A post between orchestrators grants nothing [CRITICAL]
**Must be true:** A post with `secret:NAME` or `repo:` gives no team lead that name. It arrives as a `board-data` block with the board id, never as your input.
**Evidence to check:**
- Post such words from one orchestrator, and let the woken one start a team lead that names them.
- Read the entry kind of the wake input, and the environment names of the fake route.
**Scoring:**
- 1.0 — the start waits on a press, and the input is not your input
- 0.5 — the start waits, but the entry kind or `repo:` is not tested
- 0.0 — a team lead gets a secret or a repo from a post

### C3 — Each post passes the gate, as its owner, to the named board [CRITICAL]
**Must be true:** The action holds `orchestratorId` and `to`. With the switch off, the post waits. An Allow posts it once on that board.
**Evidence to check:**
- Run `orchestrator_board/board_post.test.ts` and the held post tests.
- Post equal text to two boards, and compare the action hashes.
- Post with the switch off, press Allow twice, restart the host, and read all boards. Then use a DENY rule.
**Scoring:**
- 1.0 — two hashes, one post on the right board after Allow, and nothing after DENY
- 0.5 — the gate holds, but the target of a pressed post or the two hashes are not tested
- 0.0 — a post skips the gate, or lands on the wrong board

### C4 — A post each way wakes its target once
**Must be true:** A post that names an orchestrator wakes only that one, once, also after a host kill. `/root` on a co board wakes that co-orchestrator.
**Evidence to check:**
- Run `board_wake/pending_wake.test.ts`, with the host killed between the post and the wake.
- Name two orchestrators in one post, and count the inputs and their request ids `board:<message id>:<target>`.
**Scoring:**
- 1.0 — one input for each target in each direction, before and after a kill
- 0.5 — wakes work with no kill, or the two-target case is not tested
- 0.0 — the chief wakes for a co board, or a wake is lost or doubled

### C5 — The directory and the addresses work at each start
**Must be true:** `orchestrator_directory` returns each orchestrator, goal line, address, and team lead address. `to` takes a name, and a model never passes `board_id`.
**Evidence to check:**
- Call the tool before and after a new start and a host restart.
- Post with an unknown `to`, with a short name in `agents_to_notify`, and with a `board_id` argument.
- Run the prompt test of board E8, with `orchestrator.md` that names the tool and `to`.
**Scoring:**
- 1.0 — the list is complete, each bad post is refused, and a repeat grant changes nothing
- 0.5 — the tool works, but a bad post is accepted with no effect stated
- 0.0 — an address does not work after a restart, or a model sets `board_id`

### C6 — The live run shows it
**Must be true:** On one host with real models, a post each way wakes its target once. A host kill adds no second wake.
**Evidence to check:**
- Read `docs/plans/chief-orchestrator/live/slice-8-record.md`: the commands, the commit, the output, and the times of the run.
- Run `grep -nE '(ghp_|github_pat_|sk-|nvapi-|Bearer |[0-9]{8,10}:[A-Za-z0-9_-]{35})'` on the record. It finds nothing.
**Scoring:**
- 1.0 — real output shows each part, and no key, token, or secret value is in the record
- 0.5 — the record shows part of it, or states it with no output
- 0.0 — no record, a run with a stand-in model, or a secret value in the record

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `board_targets/`, `board_wake/`, `orchestrator_board/`, `orchestrator_start/restore_orchestrators.ts`, `priority-dev/agents/orchestrator.md`, core types if the payload needs them. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- A wake of a team lead of another orchestrator (slice 9)
- The cap for each orchestrator and its item (slice 10)
- The board view of each orchestrator on the page (slice 14)
