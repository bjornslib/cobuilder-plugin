# Rubric: Slice 15 — A to-read list holds what needs no decision

Feature: chief-orchestrator
Epic: chief-orchestrator/C4
Slice goal: A message, a done job, and a day report sit in Read. A mark moves each one out. No item with a decision is there.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — A decision is never in Read, and a mark closes none [CRITICAL]
**Must be true:** No open item or start card is in `read`. A read mark on a decide entry leaves it open in `decide`.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- inbox`.
- Open one item of each kind that exists, and read `GET /api/inbox`.
- Post `read` with the key of an item and of a card to `POST /api/inbox/due`, and read both lists.
**Scoring:**
- 1.0 — no decision is in `read`, and the two posts close and move nothing
- 0.5 — the list is clean, but the mark on a decide key is not tested
- 0.0 — a decision is in `read`, or a mark hides or closes it

### C2 — Only you set a mark [CRITICAL]
**Must be true:** `POST /api/inbox/due` needs the page token. No orchestrator or team lead has a tool that marks.
**Evidence to check:**
- Post with no token. List the tools of each role and of a team lead.
**Scoring:**
- 1.0 — the post changes nothing, and no tool exists
- 0.5 — the token holds, but the tool lists are not checked
- 0.0 — a model or a tokenless request marks an entry

### C3 — Read holds the three kinds of every orchestrator
**Must be true:** It holds each message that does not answer your input, each done job, and a day report for every orchestrator.
**Evidence to check:**
- Seed a chief and a co-orchestrator message, an answer to your input, a done Reading, a record closed as `done`, and a day report.
- Read the list and the report.
**Scoring:**
- 1.0 — each kind shows with its source, the answer does not, and the report names both orchestrators
- 0.5 — one kind or the second orchestrator in the report is missing
- 0.0 — the list is empty, or two kinds are missing

### C4 — A mark moves one entry out and it stays out
**Must be true:** After `Mark read`, the entry leaves `read`, also after a host restart. Other entries stay.
**Evidence to check:**
- Mark one of three, restart the host, and read the list.
**Scoring:**
- 1.0 — two stay, one is gone, in newest-first order
- 0.5 — the mark is lost at a restart
- 0.0 — the mark does nothing

### C5 — The Read tab works
**Must be true:** The tab shows its count and `Mark read`. A failed save keeps the entry and says so.
**Evidence to check:**
- Serve the real web page from a fake host with read entries that hold markup.
- Browser check with the ChromeDevTools MCP tools: mark each entry, and read the console messages.
**Scoring:**
- 1.0 — the entry leaves, the count drops, focus moves, the empty text shows, and markup is text
- 0.5 — the mark works, but count, focus, or empty text is wrong
- 0.0 — you cannot mark from the page

## Regression check

- All tests that passed before this slice must still pass.
- Files outside this scope remain unchanged, unless the slice report gives the reason: `chief_inbox/`, `engineer_channels/web_page/`, the day report. Tests, test support, and `DDD-VOCABULARY.md` can also change.

## Out of scope — do not penalise

- Due dates, snoozes, and reminders (slice 16)
- A mark for all entries
- The `finish_goal` tool that closes a goal as done (slice 17)
