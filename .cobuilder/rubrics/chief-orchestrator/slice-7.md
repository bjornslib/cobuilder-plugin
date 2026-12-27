# Rubric: Slice 7 — You confirm a start card on Telegram

Feature: chief-orchestrator
Epic: chief-orchestrator/C1
Slice goal: The card arrives with its names and a code, in the chat that started the turn or your all-jobs chat. Your `/confirm` starts it once. A forwarded or bot `/confirm` starts nothing.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Only your typed `/confirm` with the right code starts it [CRITICAL]
**Must be true:** A forwarded, bot, unknown-sender, wrong, or old `/confirm` starts nothing. Code reads `/confirm` before it admits an input. No model text confirms.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- telegram_gateway`.
- Send each bad form: forwarded, `is_bot`, a sender outside the list, a wrong number, a wrong hash part, and a closed card.
- Make an orchestrator and a team lead write the code in their answer. Read the inputs of each conversation after each case.
**Scoring:**
- 1.0 — no case starts anything, and no conversation gets `/confirm` as your input
- 0.5 — forwarded and bot are tested, but one other case is not
- 0.0 — any of these starts a co-orchestrator

### C2 — One card starts once [CRITICAL]
**Must be true:** A repeated update, a second `/confirm`, a confirm on both the page and Telegram, or a host restart gives one co-orchestrator.
**Evidence to check:**
- Run each case in the gateway tests, and count the conversations.
- Send `/confirm` when the number is full.
**Scoring:**
- 1.0 — one conversation in each case, and the full case keeps the card open with a reason
- 0.5 — a repeat is safe, but the page-then-Telegram or restart case is not tested
- 0.0 — a card starts twice

### C3 — The card reaches the right chat with each name
**Must be true:** The card goes to the chat of the starting message, else the all-jobs chat. It holds the name, repo, secret names, derived token name, and code `<number>-<8 characters>`.
**Evidence to check:**
- Read the fake Telegram messages for a turn from Telegram, and for a turn from the web with the all-jobs setting.
- Open two cards with equal fields, and compare their codes. Search each message for a vault value.
**Scoring:**
- 1.0 — right chat in both cases, each name shown, two different codes, and no secret value
- 0.5 — the card arrives, but a name, the second chat case, or the unique code is missing
- 0.0 — the card does not arrive, goes to another chat, or holds a secret value

### C4 — A refused command says why
**Must be true:** A known sender gets the reason for a forwarded, bot, or old `/confirm`. An unknown sender gets no reply and no input.
**Evidence to check:**
- Read the replies of the fake Telegram in the refusal tests, also for an unknown sender.
**Scoring:**
- 1.0 — each of the three gets a clear cause, and the unknown sender gets nothing
- 0.5 — one of the three gets no cause
- 0.0 — a known sender gets no reply, or an unknown sender gets one

### C5 — The live run shows it [CRITICAL]
**Must be true:** With the real Telegram bot, a card arrives, a forwarded `/confirm` starts nothing, and your typed `/confirm` starts it once.
**Evidence to check:**
- Read `docs/plans/chief-orchestrator/live/slice-7-record.md`: the commands, the commit, the output, and the times of the run.
- Run `grep -nE '(ghp_|github_pat_|sk-|nvapi-|Bearer |[0-9]{8,10}:[A-Za-z0-9_-]{35})'` on the record. It finds nothing.
**Scoring:**
- 1.0 — real output shows each part, and no key, token, or secret value is in the record
- 0.5 — the record shows part of it, or states it with no output
- 0.0 — no record, a run with a stand-in model, or a secret value in the record

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `engineer_channels/telegram_gateway.ts`, `telegram_channel.ts`, `orchestrator_start/`, `telegram_delivery/`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- Messages of a co-orchestrator on Telegram, with `[name]` (slice 13)
- A cost target or a reject on Telegram
