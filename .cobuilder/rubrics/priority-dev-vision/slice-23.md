# Rubric: Slice 23 — Telegram follows a job

Feature: priority-dev-vision
Epic: priority-dev-vision/E8
Slice goal: A job that the engineer starts on Telegram sends each later message to him, each escalation, and each attention item to his chat, and a job from the web page sends none. With `--telegram-all-jobs bjorn_u`, every job sends to that user's chat once he has written to the bot. A live run shows a team lead's result reach the chat with no question from the engineer
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — A Telegram job talks to its chat [CRITICAL]
**Must be true:** A team lead that the orchestrator starts while it answers a Telegram input belongs to the chat of that input. A later orchestrator message to the engineer about that job, an `Escalate:` answer, and a new attention item of that team lead each go to that chat once. The answer to a Telegram input is not sent a second time. A team lead started from a web answer sends nothing to Telegram, and the web page still shows every message.
**Evidence to check:**
- Host tests with a scripted model and a fake Telegram port: the sent messages, their chat ids, and the page state.
**Scoring:**
- 1.0 — the job chat, the three message kinds, the no-double-send, and the web job are tested
- 0.5 — the job chat works, but a message kind or the web-job case is untested
- 0.0 — no test

### C2 — The all-jobs setting [CRITICAL]
**Must be true:** `web_page_host.ts --telegram-all-jobs <username>` sends the messages of every job to the chat of that username. The host learns the chat from an update whose sender has that username and keeps it in the store, so a restart keeps it. Before it knows the chat, it holds the messages and sends them when it learns the chat. Without the option, only Telegram jobs send.
**Evidence to check:**
- Tests: a web job with the setting sends nothing before the user writes, and the held messages after; a restart keeps the chat; no option, no send.
**Scoring:**
- 1.0 — all tested
- 0.5 — the setting sends, but the hold or the restart is untested
- 0.0 — no setting

### C3 — Delivery is safe
**Must be true:** A message over 4096 characters goes in parts in order. After a host restart, no message goes a second time. The bot token appears in no log line, error, or store row.
**Evidence to check:**
- Tests for the split, the restart, and the token scan.
**Scoring:**
- 1.0 — all three tested
- 0.5 — two of three
- 0.0 — fewer

### C4 — A live job reaches the chat
**Must be true:** A live run on the web page host with `--team-leads lightning`: the engineer gives a goal on Telegram, the team lead finishes, and the orchestrator's result reaches his chat without a question from him. The evidence quotes the request id of the goal, the start of the team lead, the sent message ids or times, and a token scan.
**Evidence to check:**
- The live evidence file of this slice and the store of the run.
**Scoring:**
- 1.0 — the result reached the chat, and the evidence quotes it
- 0.5 — a message reached the chat, but not the result of the job
- 0.0 — no live run

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/telegram_delivery/ (new), the Telegram wiring in priority-dev/hosts/durable/engineer_channels/ (`telegram_gateway.ts`, `web_page_host.ts`), the job record that `start_team_lead` writes, the notifier wiring, and the evidence file of this slice.

## Out of scope — do not penalise

- A second Telegram user, or a group chat.
- Commands on Telegram such as Allow or Deny of an attention item.
