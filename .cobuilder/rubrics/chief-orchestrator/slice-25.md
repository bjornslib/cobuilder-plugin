# Rubric: Slice 25 — A team lead asks you and only you answer

Feature: chief-orchestrator
Epic: chief-orchestrator/C7
Slice goal: `raise_blocker` with `to: engineer` opens an item and writes no thread. No model send reaches that team lead. Your words reach it as typed.
Test command: `cd priority-dev && npm test`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — No model send reaches a lead that asked you [CRITICAL]
**Must be true:** While it waits, each unpressed `continue`, `reply`, and `board-steer` gets ASK, under any policy file or decider, also after a restart.
**Evidence to check:**
- Run `cd priority-dev && npm test`, and find the `engineer_question` and `policy_execution` tests in the output.
- With the answer switch on and an allowing decider rule, steer the lead as its owner. Wake it from a post of another orchestrator.
- Break the policy file, kill the host, restart it, and repeat.
**Scoring:**
- 1.0 — the fake route gets nothing in each case, and the rule `lead-asked-engineer` decides
- 0.5 — the steer is held, but the board wake or the restart is not tested
- 0.0 — any model send reaches it without your press

### C2 — Only your words answer, as typed, once [CRITICAL]
**Must be true:** A page answer or your `#N` reaches the lead unchanged with no model in the path. A forwarded or bot message sends nothing. The owner gets one note.
**Evidence to check:**
- Answer with line breaks, markup, and `secret:` text. Read the bytes at the fake route, and count model calls before the send.
- Answer twice, with no token, as forwarded Telegram, and as bot Telegram. Answer a stopped lead.
**Scoring:**
- 1.0 — the text is equal, sent once after a start of the stopped lead, each bad try sends nothing, and one note reaches the owner
- 0.5 — the text arrives, but the forwarded or double case is not tested
- 0.0 — a model changes or writes the answer, or another source answers

### C3 — `to: engineer` opens an item and writes no thread [CRITICAL]
**Must be true:** The call opens one `engineer-question` item with problem, tried, and need. No board holds it. No lead or orchestrator can be named `engineer`.
**Evidence to check:**
- Call the tool through the team lead bridge, and read the boards and items.
- Propose an orchestrator and start a lead with the name `engineer`. List the tools of a sub agent.
**Scoring:**
- 1.0 — one item with the right owner, no thread, both names refused, and no sub agent tool
- 0.5 — the item opens, but a name or the sub agent case is not tested
- 0.0 — a thread is written, or a model can answer the question

### C4 — The wait keeps the studio awake
**Must be true:** An open Engineer question counts as a wait by the sleep rule of board E9.
**Evidence to check:**
- Run the `keep_awake/` test with only such a question, inside and after the wait limit.
**Scoring:**
- 1.0 — it counts inside the limit and not after it
- 0.5 — it counts, but the limit is not tested
- 0.0 — the studio stops at once

### C5 — You answer it on the page
**Must be true:** The entry is in Decide with an Answer box. A closed item keeps your text and says so.
**Evidence to check:**
- Serve the real web page from a fake host with one Engineer question that holds markup.
- Browser check with the ChromeDevTools MCP tools: answer it, try a second tab, and read the console messages.
**Scoring:**
- 1.0 — the three parts show as text, one send, and the entry goes to Handled
- 0.5 — the answer works, but the closed case is wrong
- 0.0 — you cannot answer from the page

### C6 — The core copies and the prompt match
**Must be true:** Each core copy equals the source, and `team_lead.md` says when to ask you.
**Evidence to check:**
- Run `cd priority-dev && npm run sync-core && git status --short`, then `npm test`, and the prompt test of board E8.
**Scoring:**
- 1.0 — no file changes, all tests pass, and the prompt names the target
- 0.5 — the tests pass, but the prompt is unchanged
- 0.0 — a core copy differs

### C7 — The live run shows it
**Must be true:** With a real Pi team lead, `raise_blocker` to the engineer opens an item, and your typed words arrive unchanged.
**Evidence to check:**
- Read `docs/plans/chief-orchestrator/live/slice-25-record.md`: the commands, the commit, the output, and the times of the run.
- Run `grep -nE '(ghp_|github_pat_|sk-|nvapi-|Bearer |[0-9]{8,10}:[A-Za-z0-9_-]{35})'` on the record. It finds nothing.
**Scoring:**
- 1.0 — real output shows each part, and no key, token, or secret value is in the record
- 0.5 — the record shows part of it, or states it with no output
- 0.0 — no record, a run with a stand-in model, or a secret value in the record

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `priority-dev/team_lead_extension/`, `priority-dev/agents/team_lead.md`, `priority-dev/core/`, core copies, `team_lead_board/`, `engineer_question/`, `keep_awake/`, `engineer_channels/`, `engineer_channels/web_page/`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- The kit that turns a skill gate into this call (slice 24)
- A team lead that asks in plain text, which is answered as today
