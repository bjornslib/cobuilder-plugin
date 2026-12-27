# Rubric: Slice 16 — A due date or a reminder brings an entry back

Feature: chief-orchestrator
Epic: chief-orchestrator/C4
Slice goal: A snoozed entry returns at its time. A reminder reaches the page and Telegram, also after a studio stop, and it never keeps the studio awake.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — A snooze or a date never closes an item [CRITICAL]
**Must be true:** A snooze hides an entry until its time only. The item stays open, the team lead still waits, and the wait still counts for sleep.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- reminder_timer inbox_route`.
- Snooze a decide entry, read the item, the sleep signs, and the header count, then move the fake clock past the time.
**Scoring:**
- 1.0 — the item stays open and counted, and the entry returns at its time
- 0.5 — it returns, but the wait or the count is not tested
- 0.0 — the snooze closes the item or hides it for good

### C2 — One reminder reaches the page and Telegram, also after a stop [CRITICAL]
**Must be true:** Each reminder is sent once, redacted, to the chat that `telegramChatFor` picks. With no chat, it shows on the page only. An overdue one goes at the next start.
**Evidence to check:**
- Set a reminder, move the clock, restart the host, and count the sends and the page entry.
- Set one, stop the host before its time, and start it after. Then clear one before its time with `null`.
**Scoring:**
- 1.0 — one page entry and one send to the right chat, or none with no chat, and nothing for the cleared one
- 0.5 — the normal case works, but the restart or overdue case fails
- 0.0 — a reminder is lost or repeats

### C3 — A reminder never keeps the studio awake [CRITICAL]
**Must be true:** A future reminder and its timer add no beat and no sleep sign.
**Evidence to check:**
- Run the sleep sign test with only a reminder set for one day ahead.
**Scoring:**
- 1.0 — the studio may stop at once
- 0.5 — it holds by code order, but no test shows it
- 0.0 — the reminder holds the studio awake

### C4 — A due date brings a hidden entry back and sends nothing
**Must be true:** At its time, a due date ends a snooze, and the entry shows in its list. No page message or Telegram message is added.
**Evidence to check:**
- Snooze an entry past its due date, move the fake clock to the due date, and read the lists and the fake sends.
**Scoring:**
- 1.0 — the entry is back and nothing was sent
- 0.5 — it comes back, but a message goes
- 0.0 — the due date does nothing

### C5 — You set, see, and clear each time
**Must be true:** `due`, `remindAt`, and `snoozedUntil` save and clear through the route. The reminders list shows the next time first.
**Evidence to check:**
- Serve the real web page from a fake host with three entries.
- Browser check with the ChromeDevTools MCP tools: press Later, Set, and Clear, fail one save, and read the console messages.
- Compare the states with `interaction-design.md`, section 3.2 (ReminderControl).
**Scoring:**
- 1.0 — fields, `Saving…`, `Saved.`, `Not saved.` with kept values, and order all match
- 0.5 — the times save, but a state or the order is wrong
- 0.0 — you cannot set a time

### C6 — The live run shows it
**Must be true:** With the real studio and Telegram bot, the studio stops on time with a reminder set. That reminder arrives after the next start.
**Evidence to check:**
- Read `docs/plans/chief-orchestrator/live/slice-16-record.md`: the commands, the commit, the output, and the times of the run.
- Run `grep -nE '(ghp_|github_pat_|sk-|nvapi-|Bearer |[0-9]{8,10}:[A-Za-z0-9_-]{35})'` on the record. It finds nothing.
**Scoring:**
- 1.0 — real output shows each part, and no key, token, or secret value is in the record
- 0.5 — the record shows part of it, or states it with no output
- 0.0 — no record, a run with a stand-in model, or a secret value in the record

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `chief_inbox/`, `attention_notification/attention_notifier.ts`, `telegram_delivery/telegram_outbox.ts`, `engineer_channels/web_page/`. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- A reminder that wakes a stopped studio
- A second send after a studio stop that lost the sent mark
