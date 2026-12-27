## Problem

One orchestrator holds every goal. Its questions, reports, and work share one
page, and nothing holds what is due. A second orchestrator cannot run beside it
safely. The CoBuilder method stays in Claude Code, so team leads cannot follow it.

## Why this approach

A separate process for each child reuses the code that exists and keeps one writer
for each store. Only host code writes on the pipe, so the chief model sends no message to
a running child. The chief inbox is a view of child records, so no fact has two writers. A
build step keeps the plugins as the one source of each skill.

## Proposed epics

1. `cobuilder-kit`: priority.dev ships the CoBuilder skills and agents, and a team lead runs them.
2. `child-orchestrators`: the chief starts a child from a confirmed card, within a count and cost limit. You can stop it.
3. `one-inbox`: the items of every orchestrator show in one inbox, and each answer goes back to the one that asked.
4. `read-and-remind`: a to-read list, due dates, and reminders.
5. `follow-up`: a working list with owner and next check, and one follow-up before a stuck item reaches you.
6. `standing-rules`: the chief starts or stops a child alone only where your rules file allows it.

## Needs first

The design uses parts of `openrig-borrowings` that are not built. Its grant rule
must land first, because today a model input can grant a secret.

## Proposed glossary terms

`Chief orchestrator`, `Child orchestrator`, `Start card`, `Child pipe`,
`Chief inbox`, `Rules file`, `Engineer question`, and `CoBuilder kit` are in
`DDD-VOCABULARY.md`.

## Alternatives considered

See `intent.json`, ADR-0059, and ADR-0060.

## Out of scope

- Orchestrators on more than one engineer machine, or a depth of more than one.
- A web page for a child, or messages that the chief model writes to a child.
- The `cobuilder-memory` mod and the Claude Code mods in the Pi package.
- Free-text answer options on inbox items.
- Reading mail, chat, or calendars for the chief.

## How this was tested

No code of the design exists or ran. The facts about Pi and the plugins come from
reading the files.

## Where to focus

Whether any model text but the goal can reach a child, or any can reach a grant or the rules file. Whether a
model can approve a CoBuilder gate. Whether two hosts share a folder, a bot, or a
token. Whether a Pi skill runs with no second copy by hand.
