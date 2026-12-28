# Rubric: Slice 3 — A co-orchestrator runs its own team lead

Feature: chief-orchestrator
Epic: chief-orchestrator/C1
Slice goal: Its team lead gets the card names only. Its stops, items, and blockers reach it, not the chief. A name that your message lacks waits for your press. No orchestrator steers the lead of another.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — A team lead gets only the names of the starting message of that turn [CRITICAL]
**Must be true:** The first turn of a co-orchestrator gives the card names with no press. Each other name waits on a `grant` item that holds the owner.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- own_team_leads`.
- Start a team lead with a name that the card lacks, then with a name that only the chief was given.
- In a turn that a team lead stop, a board post, or a tool result started, start a lead with a card name.
- Read the environment names of the started team lead in the test.
**Scoring:**
- 1.0 — card names pass in the first turn only as stated, and each other case waits with the right owner
- 0.5 — a new name waits, but the later-turn cases are not tested
- 0.0 — a team lead gets a secret or a repo that no starting message and no press gave

### C2 — No orchestrator reaches the team lead of another [CRITICAL]
**Must be true:** Steer, restart, transcript, and inspection tools refuse a team lead of another owner, and nothing is sent or read.
**Evidence to check:**
- Run each of the four tools with a foreign `childId`: chief to co, co to chief, and co to co.
- Read the fake route after each call. It got nothing.
**Scoring:**
- 1.0 — all four tools refuse in all three directions, and the reply gives no text of the lead
- 0.5 — steer is tested, but one of the other tools is not
- 0.0 — any tool reaches or reads a foreign team lead

### C3 — Stops, blockers, items, and presses go to the owner [CRITICAL]
**Must be true:** A stop, a blocker wake, an escalation item, and an interrupted board call of a lead reach its owner, not the chief. A press acts as the owner.
**Evidence to check:**
- Run the tests with a lead of a co-orchestrator that stops, raises a blocker, and hits a host kill during a board call.
- Make the co-orchestrator answer with `Escalate:`. Read the owner of the item.
- Press Allow on its held steer and its held post. Read which conversation gets the note.
**Scoring:**
- 1.0 — each input and item reaches the owner once, and the chief gets none of them
- 0.5 — stops reach the owner, but a wake, a press, or a report goes to the chief
- 0.0 — the chief gets the stop or the blocker of a co-orchestrator lead

### C4 — The seat and the post use the family of the owner
**Must be true:** The seat of the new lead joins the board family of the co-orchestrator. The co-orchestrator posts on its own board through `board_post` and the gate.
**Evidence to check:**
- Read the member list of each family after the lead starts.
- Post from the co-orchestrator with the answer switch on, then off.
**Scoring:**
- 1.0 — the seat is in one family, the post lands on the own board, and the switch off holds it
- 0.5 — the family is right, but the gate case is not tested
- 0.0 — the lead sits in the family of the chief, or a post skips the gate

### C5 — The page shows the owner of each team lead and press
**Must be true:** Each team lead row and item of the co-orchestrator shows its name.
**Evidence to check:**
- Serve the real web page from a fake host with a chief lead and a co-orchestrator lead with one grant item.
- Browser check with the ChromeDevTools MCP tools: take a snapshot and read the console messages.
**Scoring:**
- 1.0 — each row and item names the right owner, with no console error
- 0.5 — rows name the owner but items do not
- 0.0 — the page shows the wrong owner or none

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `team_lead_oversight/`, `team_lead_board/`, `engineer_channels/engineer_press.ts`, `orchestrator_board/press_held_post.ts`, `board_wake/`, `secret_sharing/engineer_grant.ts`, the escalation watch, `engineer_channels/web_page/`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- Restore of team leads after a host start (slice 4)
- Posts to the board of another orchestrator (slices 8 and 9)
- Stop, the inbox lists, and the orchestrator list (slices 6, 11, 12)
