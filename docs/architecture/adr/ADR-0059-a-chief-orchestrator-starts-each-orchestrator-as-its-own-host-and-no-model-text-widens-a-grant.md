---
title: "ADR-0059: a chief orchestrator starts each orchestrator as its own host, and no model text widens a grant"
status: active
type: architecture
last_verified: 2026-12-27
owner: bjoerns
id: ADR-0059
name: "A chief orchestrator runs other orchestrators as separate hosts"
state: tentative
groups: [priority-dev, orchestration]
approved_by: ""
problem: "One orchestrator holds every goal, and a second one cannot run beside it safely."
decision: "The chief orchestrator is a host that starts each child orchestrator as its own host after a confirmed start card, builds one inbox from their records, and reaches them through a path that grants nothing."
alternatives:
  - option: "Several orchestrator conversations in one host."
    rejected_because: "Items and authorization records collide in one store, and each surface targets one orchestrator."
  - option: "A board file that the agent writes, as chief-of-staff does."
    rejected_because: "No lock, the model writes the facts, and a model-written option goes back as your words."
  - option: "The chief writes to a child through the web answer route."
    rejected_because: "Model text would count as the engineer's input."
  - option: "The chief runs team leads itself."
    rejected_because: "It would do the work and hold more authority than it needs."
  - option: "A free-text rule for what the chief may do alone."
    rejected_because: "The model would judge its own authority (ADR-0057)."
forces:
  - "The engineer asked for a chief orchestrator that starts other orchestrators."
  - "Only one process writes a Durable store (ADR-0054)."
  - "A secret or a repo reaches a team lead only when the engineer names it (ADR-0057)."
  - "A closed policy file is the one control for what runs without a press (ADR-0055)."
  - "Telegram allows one long poll for each bot."
related_decisions:
  - {type: depends-on, target: ADR-0054}
  - {type: depends-on, target: ADR-0055}
  - {type: depends-on, target: ADR-0057}
  - {type: depends-on, target: ADR-0058}
  - {type: is-related-to, target: ADR-0060}
related_concerns: []
history:
  - { state: tentative, date: 2026-12-27, note: "Drafted by an agent from the engineer's request and a review of ray-amjad/chief-of-staff. The engineer did not take part in an interview or a challenge." }
maps_to:
  context: cobuilder-priority
  modules: [priority-dev/hosts/durable/chief_orchestration, priority-dev/hosts/durable/chief_inbox, priority-dev/hosts/durable/engineer_channels, priority-dev/hosts/durable/secret_sharing]
  rule: "No model text reaches the engineer path of a child, a grant, or the rules file."
delivers:
  capability: "The engineer talks to one chief, sees one inbox, and runs several orchestrators."
  benefit: "Goals stay apart, and only decisions and due items reach the engineer."
  beneficiary: [developer, operator]
related:
  - "docs/architecture/contexts/cobuilder-priority/boundary.yaml"
---

# ADR-0059: the chief orchestrator

## Context

The Durable host holds one orchestrator, one store, one page, one token, and one
policy file. Its attention items and authorization records are keyed by an action
hash that leaves out the author. So two orchestrators in one store would share
them. A second host process works in isolation today. It needs its own port and
token, and only one process may poll a Telegram bot.

The engineer reviewed `ray-amjad/chief-of-staff`. It has no code that starts
another agent. It has a useful inbox shape: a list to read, due dates and
reminders, a working list with an owner and a next check, one follow-up to stuck
work, and a rules file that the person writes.

## Decision

**Shape.** The chief orchestrator is the same host in a chief mode. It has no team
leads. Its tools propose a child, list children, and send a follow-up. Each child
is a separate host process with its own store, port, tokens, policy file,
settings file, jobs root, and repo mirrors.

**Start.** The chief proposes a start card: goal, repo, secret names, team lead
model, and cost cap. The engineer confirms it, bound to its hash, as for a team
file. Only then does the host start the child and record the granted names. A rule
of the engineer may allow a start with no card, within the names that the rule
holds. A child has no tool that starts an orchestrator.

**Two paths.** The engineer path carries what the engineer typed or pressed. Code
relays it to the child, and it can grant. The chief path carries model text. The
child labels it as the chief, and it grants nothing. Each path has its own token.
No model has a tool that uses the engineer path or reads a token.

**Inbox.** The chief reads the records of each child and builds one inbox: to
decide, to read, working, reminders, and handled. The child stays the one writer
of its items. A press goes to the child that owns the item, and the chief shows
its outcome. Buttons are fixed by code. The engineer sets due dates, snoozes, and
reminders.

**Follow-up.** A working entry has an owner and a next check. A stuck child gets
one follow-up, with text that code writes. If it is still stuck at the next check,
the engineer gets an item.

**Rules file.** `<store>.rules.json` has a closed schema. It names what the chief
may do alone: start a child within limits, send a follow-up, and stop a child.
Only the engineer writes it. Code reads it, and no model does.

**Limits.** A count of running children, a cost cap for each child, and a stop
control. The chief restarts a child that dies, a limited number of times.

**Telegram.** Only the chief polls the bot.

## Consequences

- **Positive:** goals stay apart, and one inbox shows what needs the engineer.
- **Constraint introduced:** model text never reaches the engineer path, a grant,
  or the rules file.
- **Negative:** more processes, more model calls, and more tokens to protect. A
  child and the chief run on one machine, so a process of that user could read a
  token file.

## Value delivered

- **New capability:** several orchestrators under one inbox.
- **Benefit:** the engineer deals with decisions and due items only.
- **Beneficiary:** the engineer as developer and as operator.

## Maps to

Proposed modules `chief_orchestration` and `chief_inbox` under
`priority-dev/hosts/durable`.
