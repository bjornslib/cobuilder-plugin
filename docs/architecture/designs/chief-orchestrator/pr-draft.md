## Problem

One orchestrator holds every goal. It cannot start another, and no orchestrator
can address another. Its items and reports share one page, with no list to read
and no due date. The CoBuilder method stays in Claude Code, so team leads cannot
follow it.

## Why this approach

A co-orchestrator is a new conversation in the Durable host that exists, so one
process and one SQLite store hold every goal. The Board already has addresses, a
gate, and a wake outbox. The host adds a board target for each orchestrator, and
an owner on each record. A post carries data and never a grant. A build step
keeps the plugins as the one source of each skill.

## Proposed epics

1. `many-orchestrators`: the chief starts a co-orchestrator from a confirmed card, and each record has an owner.
2. `board-targets`: orchestrators address each other and each other's team leads on the Board.
3. `one-page`: one inbox for all orchestrators, and a view of each conversation.
4. `read-and-remind`: a to-read list, due dates, and reminders.
5. `follow-up`: a working list with owner and next check, and one follow-up before a stuck item reaches you.
6. `limits-and-rules`: the number of co-orchestrators, an optional cost target, and your rules file.
7. `cobuilder-kit`: priority.dev ships the CoBuilder skills and agents, and a gate of a skill waits for you.

## Needs first

The design uses parts of `openrig-borrowings` that are not built. Today a model
input can grant a secret. So the named grant epic and the owner on each record
must land before a second orchestrator starts. The team lead views use its view
epic, and the limits use its settings epic.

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
- The portfolio, which is built on another branch.

## How this was tested

No code of the design exists or ran. The facts about the host, Pi, and the
plugins come from reading the files. One direct call of the grant code passed a
secret name from a board wake input. A blind review ran on the draft.

## Where to focus

Whether a post can grant a secret, a repo, or an approval. Whether two
orchestrators can collide on a record in one store. Whether two orchestrators can
wake each other without end. Whether any part adds a mechanism that Durable or
the Board already has.
