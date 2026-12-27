## Problem

One orchestrator holds every goal. It cannot start another, and no orchestrator
can address another. Its items and reports share one page, with no list to read
and no due date. The CoBuilder method stays in Claude Code, so team leads cannot
follow it.

The design starts from the planned end of board E8 and E9. Each agent then has a
role prompt, a team lead can raise a blocker, and the host runs on the studio.

## Why this approach

A co-orchestrator is a new conversation in the Durable host that exists, so one
process and one SQLite store hold every goal. The Board already has addresses, a
gate, and a wake outbox. The host adds a board target for each orchestrator, and
an owner on each record. A post carries data and never a grant. Each studio start
restores every orchestrator. A build step keeps the plugins as the one source of
each skill.

## Proposed epics

1. `many-orchestrators`: a confirmed card starts a co-orchestrator, each record has an owner, and each one survives a studio stop.
2. `board-targets`: orchestrators address each other and each other's team leads on the Board.
3. `one-page`: one inbox for all orchestrators, and a view of each conversation.
4. `read-and-remind`: a to-read list, due dates, and reminders.
5. `follow-up`: a working list with owner and next check, and one follow-up before a stuck item reaches you.
6. `limits-and-rules`: the number of co-orchestrators, an optional cost target, and your rules file.
7. `cobuilder-kit`: the Pi agent template carries the CoBuilder skills and agents, and a gate of a skill waits for you.

## Needs first

The design uses parts of `openrig-borrowings` that are not built. Slices 1 to 6,
15, and 16 of that program come before the owner work. The owner on each record
comes before a second orchestrator. The grant rule is proposed, and waits for
question 3 of that program. The team lead views use its view epic, and the limits use its settings epic.

## Proposed glossary terms

`Chief orchestrator`, `Co-orchestrator`, `Board target`, `Start card`,
`Cost target`, `Chief inbox`, `Rules file`, `Engineer question`, and
`CoBuilder kit` are in `DDD-VOCABULARY.md`.

## Alternatives considered

See `intent.json`, ADR-0061, and ADR-0062.

## Out of scope

- A second Durable host, or a second store of conversations.
- A co-orchestrator that starts another.
- Team leads that write on the board of another orchestrator.
- A policy file or an answer switch for each orchestrator.
- The `cobuilder-memory` mod and the Claude Code mods in the Pi package.
- Free-text answer options on inbox items.
- Reading mail, chat, or calendars for the chief.
- A second studio.
- The portfolio of ADR-0055, which is a separate program.

## How this was tested

No code of the design exists or ran. The facts about the host, Pi, and the
plugins come from reading the files. A blind review ran on the second draft. No
review ran after the rebase on board E8 and E9.

## Where to focus

Whether a post can grant a secret, a repo, or an approval. Whether two
orchestrators can collide on a record in one store. Whether two orchestrators can
wake each other without end. Whether a studio stop loses, repeats, or restarts
anything that you closed. Whether any part adds a mechanism that Durable or
the Board already has.
