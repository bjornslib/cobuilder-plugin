# Rubric: Slice 14 — The page shows every board and every team lead

Feature: chief-orchestrator
Epic: chief-orchestrator/C3
Slice goal: You read the board of each orchestrator and the own session of each team lead.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — The page reads boards and sessions and changes nothing [CRITICAL]
**Must be true:** Board and session routes need the page token and redact vault values. They write no post and move no read mark of an agent.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- board_view`.
- Read `GET /api/board?orchestrator=<id>` and a thread with no token, then with one. Compare the read marks before and after.
- Put a vault value in a post and in a team lead tool result, and read both views.
**Scoring:**
- 1.0 — no access without the token, no mark or post changes, and no value shows
- 0.5 — read-only holds, but redaction of one view is not tested
- 0.0 — a view changes a board, shows a secret, or opens with no token

### C2 — Each orchestrator has its own board view
**Must be true:** Each choice shows the threads of that family only. An unknown id shows no board of a co-orchestrator.
**Evidence to check:**
- Post on three boards, and read each view.
**Scoring:**
- 1.0 — each view holds its family only, also for an unknown id
- 0.5 — the views are right, but an unknown id fails the page
- 0.0 — a view mixes families, or only the chief board shows

### C3 — The own session of each team lead sits under its owner
**Must be true:** The conversation view shows the own session of each lead, grouped under its orchestrator.
**Evidence to check:**
- Run `conversation_view/conversation_route.test.ts` with a lead of the chief and of a co-orchestrator.
**Scoring:**
- 1.0 — each session shows its messages and tool calls under the right owner
- 0.5 — the sessions show with no group
- 0.0 — a session is missing or sits under another owner

### C4 — The board choice works on the page
**Must be true:** The chief is chosen first. A new choice closes the open thread and loads that board.
**Evidence to check:**
- Serve the real web page from a fake host with two co-orchestrators, one with no thread.
- Browser check with the ChromeDevTools MCP tools: choose each board, fail one request, and read the console messages.
- Compare the states with `interaction-design.md`, section 3.2 (BoardChoice).
**Scoring:**
- 1.0 — `aria-pressed`, skeleton, `No threads yet.`, and `The board did not load.` with Retry all match
- 0.5 — the choice works, but a state is wrong
- 0.0 — the page shows one board only

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `board_view/`, `conversation_view/`, `engineer_channels/web_gateway.ts`, `engineer_channels/web_page/`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- A post from the page
- The own session reader and its parsing (openrig-borrowings slice 20)
