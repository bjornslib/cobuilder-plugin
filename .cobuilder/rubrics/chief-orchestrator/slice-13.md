# Rubric: Slice 13 — Telegram carries every orchestrator

Feature: chief-orchestrator
Epic: chief-orchestrator/C3
Slice goal: Each message names its orchestrator, also `chief`. It reaches your chat, also the first one of a new orchestrator.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Your Telegram words reach the right orchestrator only [CRITICAL]
**Must be true:** A text with no `#N` goes to the chief. A `#N` answer goes to the owner of item N. A forwarded, bot, or unknown-sender message gives no input of yours.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- telegram`.
- Send each form for items of two owners. Put `[co-name]` or `#N` text inside an orchestrator message, and read all inputs.
**Scoring:**
- 1.0 — each good message reaches one owner, and no forwarded or text trick routes anything
- 0.5 — routing works, but the forwarded or unknown cases are not tested
- 0.0 — your words reach the wrong orchestrator, or a forwarded message answers

### C2 — Each message goes to your chat, with no secret [CRITICAL]
**Must be true:** Messages of every orchestrator go only to the chat that the job chat rules give, redacted.
**Evidence to check:**
- Run a message of each orchestrator with a vault value in it, with and without the all-jobs setting.
- Read the chat id and text of each fake send.
**Scoring:**
- 1.0 — each goes to the right chat, and no value appears
- 0.5 — redaction holds, but one chat rule is not tested
- 0.0 — a message goes to a wrong chat, or holds a secret value

### C3 — Each message names its orchestrator
**Must be true:** Each message to you starts with `[<name>]`, and a message of the chief starts with `[chief]`.
**Evidence to check:**
- Read the sends for the chief and two co-orchestrators: a direct answer, a later message, an item, and a long message in parts.
**Scoring:**
- 1.0 — each message, also of the chief, has the right name on its first part
- 0.5 — one kind of message, such as an item, has no prefix
- 0.0 — no message names its orchestrator

### C4 — The first message of a new orchestrator goes, and nothing goes twice
**Must be true:** A conversation made later starts at 0. An old store starts after its old entries. A restart sends nothing again.
**Evidence to check:**
- Run the outbox tests: an old store, a new co-orchestrator that speaks once, and a killed host.
**Scoring:**
- 1.0 — all three hold
- 0.5 — one of the three fails or is not tested
- 0.0 — the first message is lost, or the history floods the chat

### C5 — The live run shows it [CRITICAL]
**Must be true:** With the real Telegram bot, a new co-orchestrator sends its first message with `[name]`, and your `#N` answer reaches it.
**Evidence to check:**
- Read `docs/plans/chief-orchestrator/live/slice-13-record.md`: the commands, the commit, the output, and the times of the run.
- Run `grep -nE '(ghp_|github_pat_|sk-|nvapi-|Bearer |[0-9]{8,10}:[A-Za-z0-9_-]{35})'` on the record. It finds nothing.
**Scoring:**
- 1.0 — real output shows each part, and no key, token, or secret value is in the record
- 0.5 — the record shows part of it, or states it with no output
- 0.0 — no record, a run with a stand-in model, or a secret value in the record

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `telegram_delivery/`, `engineer_channels/telegram_gateway.ts`, and existing tests that pin the text of a chief message. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- Reminder messages (slice 16)
- Updates that are lost after 24 hours of a stopped studio
