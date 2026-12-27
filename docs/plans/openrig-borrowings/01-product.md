# Product: openrig-borrowings, epics E0 and E1

Grounded in `docs/architecture/designs/openrig-borrowings/intent.json` and
ADR-0058. The `consult` tool is not in this session, so project memory was not
asked.

## Problem

Two faults can hurt you today.

- The orchestrator writes the task of a team lead. A name in that task gives the
  team lead one of your secrets, or your GitHub token, even when you did not
  name it.
- A host restart forgets every team lead. The page shows none. You cannot send
  them a message. Work that finished while the host was down is never read.

## Success metric

- After a host restart, each started team lead is listed and takes a message
  again. Target: all of them.
- A secret or a token reaches a team lead only when a message of yours names it.
  Target: every start.

The tests of each slice measure both. The restart report of slice 5 measures the
first one on the real machine.

## Announcement: the blog post before the feature

A team lead now gets only the secrets and the repo that you name. If the
orchestrator adds one, nothing starts, and the reply says which name. Team leads
now survive a host restart. Each one is still listed, and the first message to it
wakes it on the same work. Work that finished while the host was down is read
once. If a run was cut off, you are told once.

## Screens

no UI change

## Questions for this gate

The engineer approved both proposals.

1. After a restart a team lead shows `lost link` until a message wakes it. The
   page already has that status. A new `parked` status needs an interaction
   design first. Proposal: keep `lost link`.
2. Team leads never leave the list. An "End team lead" control is not in these
   epics. Proposal: decide it after E1.
