# Product: openrig-borrowings, epics E1 and E2 on the board branch

Grounded in `docs/architecture/designs/openrig-borrowings/intent.json` and
ADR-0059. The facts come from reading `design/priority-dev-board` on 2026-12-27.
No live host ran. Epic E0 is built.

## Problem

The board branch saves a record of each team lead and can start a stopped one
again. These faults are left.

- A team lead can put a link where its session file is. The host then reads any
  file that the host user can read, and may show it to the orchestrator.
- A stopped team lead takes no steer until the orchestrator starts it again.
- A team lead that starts again uses the model that the host has now, and not the
  model that it started with.
- Work that finished while the host was down is never read. A steer that was lost
  is not reported.
- The same task can start a second team lead after a host restart.
- A question to you closes with no stated reason, and no list keeps it.

## Success metric

- The host reads a session file only as a normal file. Target: every read.
- After a host restart, each started team lead takes an answer on its own session
  and model. Target: all of them.
- Each closed question shows one reason. Target: all of them.

The tests of each slice measure all three. A restart report on the real machines
measures the second one.

## Announcement: the blog post before the feature

Your team leads now come through a restart. Send an answer to a stopped team lead,
and it wakes on the same work and the same model. You hear once about work that
finished while the host was down, and about a steer that was lost. Each question
stays open until it closes, and the page shows why it closed. A team lead can no
longer make the host read your files.

## Screens

The page gains a closed list of questions and an item kind. The approved choices
P1 to P5 of the first interaction design still apply. Gate 2b checks them against
the page of the board branch.

## Order

The link fault is built first, because it is in the code today.

## Questions for this gate

Each has a proposal. With no answer, nothing moves past this gate.

1. Should an answer or a steer to a stopped team lead start it at once? Proposal:
   yes, as ADR-0057 says.
2. After a restart, a stopped team lead shows `lost link` until something starts
   it. Proposal: keep that word.
