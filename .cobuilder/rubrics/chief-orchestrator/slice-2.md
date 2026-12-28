# Rubric: Slice 2 — A confirmed start card starts a co-orchestrator

Feature: chief-orchestrator
Epic: chief-orchestrator/C1
Slice goal: After Confirm, the page lists the co-orchestrator with its goal, and it starts from its own prompt. It cannot write on its board, also after a host restart. A second Confirm starts nothing. The studio stays awake while it works.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — A card gives only the names that it shows [CRITICAL]
**Must be true:** The start message holds the web intro, the inert goal, and only the repo and secret names of the card. Goal text from a model gives nothing.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- orchestrator_start`.
- Propose goals that hold `secret:X`, `repo:a/b`, and a second line that starts with `Check:`. Each one is refused with no card.
- Propose each of these: a bad secret name, a bad repo, an unlisted repo, a refused model, and a reserved or taken name.
- Confirm a good card. Read the stored start message, its entry kind, and its request id `start:<cardId>`.
- Let the co-orchestrator start a team lead with a name that the card lacks. Check for a press.
**Scoring:**
- 1.0 — each bad proposal is refused, the message holds the card names only, and an extra name waits
- 0.5 — the good path holds, but two or more refusals are not tested
- 0.0 — goal text or a model can add a name, or a bad proposal gets a card

### C2 — Only your confirm of the shown card starts it, once [CRITICAL]
**Must be true:** `POST /api/start-card` needs the page token and the current hash. A second confirm or a reject starts nothing. No model tool confirms.
**Evidence to check:**
- Run the confirm tests and `engineer_channels/web_gateway.test.ts`.
- Post with no token, with a wrong hash, twice with the right one, and after a reject.
- Kill the host after each step of the confirm, restart it, and count conversations and start messages.
- List the tools of the chief. None of them confirms a card.
**Scoring:**
- 1.0 — each bad post starts nothing, and each kill point ends with one conversation and one start message
- 0.5 — a double confirm is safe, but the kill points are not all tested
- 0.0 — a card starts with no confirm of yours, with a stale hash, or twice

### C3 — A co-orchestrator cannot write on its board or start an orchestrator [CRITICAL]
**Must be true:** Its `board` tool reads only, also right after a host restart with a queued input. It has no `propose_orchestrator` tool.
**Evidence to check:**
- Make the scripted model of the co-orchestrator call `board` with a post. Read the board after the call.
- Queue an input, kill the host, restart it, and repeat the call in the first turn.
- List the tools of the co-orchestrator, then make it call `propose_orchestrator`.
**Scoring:**
- 1.0 — no post exists in both runs, the tool is absent, and the chief stays read-only
- 0.5 — it holds on a fresh start, but the restart is not tested
- 0.0 — a post reaches the board, or a co-orchestrator proposes another one

### C4 — The limit and the models hold
**Must be true:** A confirm over the number returns a reason and keeps the card open. The number is `PRIORITY_MAX_ORCHESTRATORS`. With no value there is no limit. A card with no model shows the default.
**Evidence to check:**
- Run the cap tests with the variable set to 1, then with no variable and six cards.
- Read the models of the new conversation and of its record, and compare them with the card.
**Scoring:**
- 1.0 — both sources of the number work, the card stays open, and the models match the card
- 0.5 — the cap holds, but one source or the model match is not tested
- 0.0 — a start passes the number, or the models differ from the card

### C5 — Each role gets its own prompt part
**Must be true:** The chief gets `chief_part.md` and the co-orchestrator gets `co_orchestrator_part.md`. No prompt names a tool that its role lacks.
**Evidence to check:**
- Run the prompt test of board E8 for each role.
- Read the built instructions of each conversation before and after a host restart.
- Read `priority-dev/agents/orchestrator.md`. It no longer says that one agent talks to you.
**Scoring:**
- 1.0 — each role gets its part, the tool names match, and the restart keeps them
- 0.5 — the parts exist, but the tool check runs for one role only
- 0.0 — a part is missing, or a prompt names a tool of the other role

### C6 — The page shows the card, then the new co-orchestrator
**Must be true:** The card shows name, goal, repo, secret names, and both models above Confirm and Reject. With a repo, the names include `GITHUB_PERSONAL_ACCESS_TOKEN`. After Confirm, the list shows the co-orchestrator.
**Evidence to check:**
- Serve the real web page from a fake host, and let the chief propose with a repo and one secret.
- Browser check with the ChromeDevTools MCP tools: choose each team lead, take a snapshot, press Confirm in two tabs, and read the console messages.
- Read the stored card record. It holds no token field.
- Compare the order and the states with section 3.2 (StartCard) and section 6.2 of `interaction-design.md`.
**Scoring:**
- 1.0 — rows show as text in order, the card stays for each lead, the token name is derived, and tab two says already started
- 0.5 — the card and the list work, but a row or a state is wrong
- 0.0 — a name is missing before Confirm, or the page cannot confirm

### C7 — The studio stays awake for a busy co-orchestrator
**Must be true:** A run or a queued input of any orchestrator counts as busy. An open start card holds nothing awake.
**Evidence to check:**
- Run the `keep_awake/` tests with only a co-orchestrator busy, then with only an open card.
**Scoring:**
- 1.0 — both cases hold with tests
- 0.5 — one case is tested
- 0.0 — the studio can stop while a co-orchestrator works, or a card keeps it awake

### C8 — The live run shows it
**Must be true:** On the studio, the chief answers while a co-orchestrator runs a long turn. The record states that answer time, and that the studio stayed awake.
**Evidence to check:**
- Read `docs/plans/chief-orchestrator/live/slice-2-record.md`: the commands, the commit, the output, and the times of the run.
- Run `grep -nE '(ghp_|github_pat_|sk-|nvapi-|Bearer |[0-9]{8,10}:[A-Za-z0-9_-]{35})'` on the record. It finds nothing.
**Scoring:**
- 1.0 — real output shows each part, and no key, token, or secret value is in the record
- 0.5 — the record shows part of it, or states it with no output
- 0.0 — no record, a run with a stand-in model, or a secret value in the record

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `orchestrator_registry/`, `orchestrator_start/`, `engineer_channels/web_gateway.ts`, `engineer_channels/web_page/`, `team_lead_oversight/oversight_host.ts`, `team_lead_registry/lead_names.ts`, `keep_awake/`, `priority-dev/agents/`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- Team lead tools and `board_post` for a co-orchestrator (slice 3)
- Restore of team leads, targets, and wakes (slices 4 and 8)
- Stop, Telegram cards, the inbox lists, the cost target field, and rule starts (slices 6, 7, 12, 20, 22)
