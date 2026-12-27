# Rubric: Slice 11 — The page opens on the chief and reaches every orchestrator

Feature: chief-orchestrator
Epic: chief-orchestrator/C3
Slice goal: You choose an orchestrator, read its conversation and team leads, and send it a message.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Your message reaches only the chosen orchestrator [CRITICAL]
**Must be true:** `POST /api/answer` uses `orchestratorId` for a free message, and the chief when it is absent. With an item or `childId`, the owner of that record decides.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- web_gateway`.
- Post with no token, an unknown id, a stopped one, and no id. Post an item answer that claims another `orchestratorId`.
- After each post, read the inputs of each conversation.
**Scoring:**
- 1.0 — bad posts admit nothing, each good one reaches one conversation, and a record owner beats the claim
- 0.5 — the chosen path works, but the stopped or the claim case is not tested
- 0.0 — a message reaches another orchestrator, or a post with no token is admitted

### C2 — Agent text is shown as text and redacted [CRITICAL]
**Must be true:** Names, goals, messages, and each conversation view of every orchestrator and team lead are redacted and shown as text.
**Evidence to check:**
- Put HTML markup and a vault value in a goal, a co-orchestrator message, and a team lead stop.
- Read `GET /api/state?orchestrator=<id>` and `GET /api/conversation/<id>`, and serve the page from that fake host.
- Browser check with the ChromeDevTools MCP tools: take a snapshot and read the console messages.
**Scoring:**
- 1.0 — each value is redacted on each route, and the markup shows as characters
- 0.5 — redaction holds on the state route only, or markup is tested in one pane
- 0.0 — a secret value shows, or markup runs

### C3 — Each orchestrator has its state and view
**Must be true:** `GET /api/state` lists each orchestrator with kind, goal, open items, and busy. `?orchestrator=<id>` gives its messages. The views list one for each orchestrator and lead.
**Evidence to check:**
- Call each route with the chief, two co-orchestrators, and one lead each.
- Run `conversation_view/conversation_route.test.ts`.
**Scoring:**
- 1.0 — the list and each view are correct and apart
- 0.5 — one view mixes entries of two goals in an edge case, or a field is missing
- 0.0 — the routes show the chief only

### C4 — The page opens on the chief and lets you choose
**Must be true:** The chief row is first and selected. A choice changes the conversation and the team leads. An unknown `#orc=<name>` shows the chief with a note.
**Evidence to check:**
- Serve the real web page from a fake host with the chief and two co-orchestrators.
- Browser check with the ChromeDevTools MCP tools: choose each row by click and by keyboard, open a bad address, and read the console messages.
- Compare the states with `interaction-design.md`, sections 3.1 and 3.2 (OrchestratorRow, BoardChoice).
**Scoring:**
- 1.0 — selection, `aria-current`, `busy` or `idle`, `n need you`, empty text, and the late-answer rule all match
- 0.5 — the choice works, but two or fewer states are wrong
- 0.0 — the page does not open on the chief, or a choice shows the wrong conversation

### C5 — The message box keeps your text and fits a narrow window
**Must be true:** A poll keeps the typed text and focus. Each new part wraps inside 390 px of its own width.
**Evidence to check:**
- Run `web_page/page_view.test.ts`.
- Browser check with the ChromeDevTools MCP tools: type, wait two polls, then set the width to 390 px and take a screenshot.
**Scoring:**
- 1.0 — text and focus stay, and no new part overflows
- 0.5 — one of the two fails
- 0.0 — both fail

### C6 — The poll time with five orchestrators is written down
**Must be true:** The slice states how long one poll takes with the chief and five co-orchestrators.
**Evidence to check:**
- Find the figure in the slice report or a linked file, then time `GET /api/state` on a fake host of that size.
**Scoring:**
- 1.0 — the figure and its method are stated, and you can run that method again
- 0.5 — a figure with no method
- 0.0 — no figure

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `engineer_channels/`, `conversation_view/`, `engineer_channels/web_page/`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- The five inbox lists (slices 12, 15, 16, 17)
- Telegram and the board view of each orchestrator (slices 13 and 14)
- Spend, target, and next check on a row (slices 17 and 20)
