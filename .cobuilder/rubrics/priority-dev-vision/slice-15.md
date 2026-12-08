# Rubric: Slice 15 — Telegram reaches the orchestrator

Feature: priority-dev-vision
Epic: priority-dev-vision/E8
Slice goal: An authenticated Telegram message reaches the orchestrator with a request id from its update id, and the answer returns. An unknown sender gets no input
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — Only a known sender reaches the orchestrator [CRITICAL]
**Must be true:** An update from an allowed Telegram user gives one input with request id `telegram:<update_id>`. An unknown user gives none. A repeat update gives no second input.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace hosts/durable`. Read `engineer_talks_to_orchestrator/telegram_channel.test.ts`.
**Scoring:**
- 1.0 — all three tested
- 0.5 — the happy path only
- 0.0 — no test

### C2 — The answer returns, and the token stays out [CRITICAL]
**Must be true:** The answer of the orchestrator returns to the same chat. The bot token appears in no log line or record.
**Evidence to check:**
- Read the reply test, and `grep -rn 'TELEGRAM_BOT_TOKEN' priority-dev/hosts/durable` finds only the environment read.
**Scoring:**
- 1.0 — both
- 0.5 — the reply only
- 0.0 — neither

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/engineer_talks_to_orchestrator/, and the evidence file of this slice.

## Out of scope — do not penalise

- The web page: slice 16
