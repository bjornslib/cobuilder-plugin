---
title: "ADR-0059: a chief orchestrator starts each orchestrator as its own host, and no model text widens a grant"
status: active
type: architecture
last_verified: 2026-12-27
owner: bjoerns
id: ADR-0059
name: "A chief orchestrator runs other orchestrators as separate processes"
state: tentative
groups: [priority-dev, orchestration]
approved_by: ""
problem: "One orchestrator holds every goal, and a second one cannot run beside it safely."
decision: "The chief orchestrator starts each child orchestrator as its own process after a confirmed start card, talks to it only through typed messages on its standard input and output, and builds one inbox from its records."
alternatives:
  - option: "Several orchestrator conversations in one host."
    rejected_because: "Items and authorization records collide in one store, and each surface targets one orchestrator."
  - option: "A board file that the agent writes, as chief-of-staff does."
    rejected_because: "No lock, the model writes the facts, and a model-written option goes back as your words."
  - option: "Each child serves HTTP on its own port, with its own tokens."
    rejected_because: "A page token is the engineer to a host. A process that reads one can act as the engineer."
  - option: "The chief model sends free text to a child."
    rejected_because: "A child turn on that text could spend a grant that the engineer gave earlier."
  - option: "The chief runs team leads itself."
    rejected_because: "It would do the work and hold more authority than it needs."
  - option: "A free-text rule for what the chief may do alone."
    rejected_because: "The model would judge its own authority (ADR-0057)."
forces:
  - "The engineer asked for a chief orchestrator that starts other orchestrators."
  - "Only one process writes a Durable store (ADR-0054)."
  - "A secret or a repo reaches a team lead only when the engineer names it (ADR-0057)."
  - "A closed file is the one control for what runs without a press (ADR-0055)."
  - "Telegram allows one long poll for each bot."
related_decisions:
  - {type: depends-on, target: ADR-0054}
  - {type: depends-on, target: ADR-0055}
  - {type: depends-on, target: ADR-0057}
  - {type: depends-on, target: ADR-0058}
  - {type: is-related-to, target: ADR-0060}
related_concerns: []
history:
  - { state: tentative, date: 2026-12-27, note: "Drafted by an agent from the engineer's request and a review of ray-amjad/chief-of-staff. A blind draft review then moved the link between chief and child from HTTP to a pipe." }
maps_to:
  context: cobuilder-priority
  modules: [priority-dev/hosts/durable/chief_orchestration, priority-dev/hosts/durable/chief_inbox, priority-dev/hosts/durable/engineer_channels, priority-dev/hosts/durable/secret_sharing]
  rule: "Only host code writes to a child. The goal is the one model text that reaches a child. No model text reaches a grant or the rules file."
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
policy file. Its items and authorization records are keyed by an action hash that
leaves out the author. So two orchestrators in one store would share them.

Today the newest input of a conversation grants a secret, unless that input is a
team lead block (`secret_names_of_turn.ts`). Slice 1 of the first
`openrig-borrowings` plan narrows this to inputs of the engineer. This program
needs that slice first.

The engineer reviewed `ray-amjad/chief-of-staff`. It has no code that starts
another agent. It has a useful inbox shape: a list to read, due dates and
reminders, a working list with an owner and a next check, one follow-up to stuck
work, and a rules file that the person writes.

## Decision

**Shape.** The chief orchestrator is the same host in a chief mode. It has no team
leads. It starts each child orchestrator as its own process and holds its standard
input and output. A child has its own store with a lock, policy file, settings
file, jobs root, and repo mirrors. It has no port, no web page, no token, and no
Telegram. The chief removes its own tokens from the environment of a child. The
team leads of a child run in the sandbox, and the chief starts no child without it.

**Start.** The chief proposes a start card: goal, repo, secret names, team lead
model, and cost cap. The goal follows the bans of a team file: no `secret:`,
`repo:`, or `Check:` line, and no hidden character. The engineer confirms the
card, bound to its hash. The chief saves the card id before it starts the process,
so a second confirm starts nothing. Host code writes the grant into the child
store. The goal reaches the child model as quoted data, never as an input of the
engineer.

**The child pipe.** The messages are typed, one JSON object on each line. Only host
code writes them. The chief sends `start`, `press`, `answer`, `follow_up`, and
`stop`. The child sends `snapshot` and `outcome`. The chief model has no way to
send a message to a running child. The goal on the start card is the one text of
that model that a child reads. Each message of the chief has an id. The chief saves it
before the send, and the child gives a repeat the same outcome.

**Routing.** Code sends an answer to a child only by an item number, or by a child
name that the engineer typed. Any other message goes to the chief. No model picks
the child.

**Inbox.** The chief builds one inbox from the newest snapshot of each child: to
decide, to read, working, reminders, and handled. The child stays the one writer
of its items. Code quotes child text as data before the chief model reads it.
Buttons are fixed by code. The engineer sets due dates, snoozes, and reminders.

**Follow-up.** A working entry is stuck when its goal is not met, it has no open
item, and nothing new arrived for 30 minutes. It then gets one `follow_up`. The
code of the child writes the text. If it is still stuck at the next check, the
engineer gets an item. An entry gets no second follow-up until the engineer acts.

**Rules file.** `<store>.rules.json` has a closed schema. It says when the chief
may start or stop a child alone. A start rule names the repo, team lead model,
cost cap, and starts for each day. It names no secret, because no one reads the
goal before such a start. A repo in a rule still gives the child the GitHub token. Only the engineer writes the file. Code
reads it, and no model does. A follow-up holds no authority, so it needs no rule.
A rule can turn it off.

**Limits.** At most three children run, unless the rules file sets another number.
At its cost cap, a child starts no team lead, sends no steer, and opens an item.
The engineer can stop any child. The chief restarts a child that dies, at most
three times, and then opens an item.

**Restart.** When the chief stops, each child reads the end of its input and exits.
At start, the chief starts each open child again. The child restores its team
leads from its own store.

**Telegram.** Only the chief polls the bot.

## Consequences

- **Positive:** goals stay apart, one inbox shows what needs the engineer, and a
  child has no port or token to leak.
- **Constraint introduced:** only host code writes to a child, a grant, or the
  rules file.
- **Negative:** more processes and model calls. A restart of the chief stops each
  child for a short time. A child has no web page of its own.
- **Negative:** the chief model cannot tell one child what another child learned.

## Value delivered

- **New capability:** several orchestrators under one inbox.
- **Benefit:** the engineer deals with decisions and due items only.
- **Beneficiary:** the engineer as developer and as operator.

## Maps to

Proposed modules `chief_orchestration` and `chief_inbox` under
`priority-dev/hosts/durable`.
