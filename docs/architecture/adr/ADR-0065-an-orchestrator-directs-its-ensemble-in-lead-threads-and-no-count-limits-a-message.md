---
title: "ADR-0065: an orchestrator directs its ensemble in lead threads, and no count limits a message"
status: active
type: architecture
last_verified: 2026-12-29
owner: bjoerns
id: ADR-0065
name: "An orchestrator directs its ensemble in lead threads, and no count limits a message"
state: decided
groups: [priority-dev, orchestration]
approved_by: bjornslib
problem: "On 2026-12-28 a slow reading dropped the stop of a team lead. The orchestrator could then not steer it, and an Allow press did nothing. The board could reach the lead, but no prompt or tool said so."
decision: "Each team lead has one lasting lead thread. Its orchestrator directs it there, and the host posts each stop there at once. The role of the sender decides whether a post is an instruction. A reading informs and never blocks a message. No count, size, or time limit stops a message or a reading."
alternatives:
  - option: "Raise the time limit of the reading."
    rejected_because: "A longer run passes any limit. The assessment also refuses a run over 160,000 characters, whatever the time."
  - option: "Improve the prompt and the tool description only."
    rejected_because: "The steer tool still needs a reading, and a team lead is told that a board post is never an instruction."
  - option: "Split the whole run into chunks at the stop."
    rejected_because: "The wait at the stop grows with the run. The engineer chose a digest that runs while the lead works."
  - option: "Keep the caps and open an item at each one."
    rejected_because: "The engineer expects thousands of messages an hour. A cap then stops normal work."
forces:
  - "Of 224 recent stops in 120 local sessions, 52 are over the size limit and get no assessment."
  - "The host drops a board steer over 10 an hour for one lead, and tells nobody."
  - "The orchestrator had the board address of the lead, and it never used it."
  - "A model turn takes seconds, so one turn for each message cannot follow thousands an hour."
related_decisions:
  - {type: amends, target: ADR-0054}
  - {type: amends, target: ADR-0056}
  - {type: amends, target: ADR-0061}
  - {type: is-related-to, target: ADR-0060}
  - {type: is-related-to, target: ADR-0063}
related_concerns: []
history:
  - { state: decided, date: 2026-12-29, note: "The engineer chose the continuous digest and the board as the channel, set who may instruct whom, and asked to remove each artificial upper limit. The details of this text wait for his review." }
maps_to:
  context: cobuilder-priority
  modules: [priority-dev/hosts/durable/steer_delivery, priority-dev/hosts/durable/stop_delivery, priority-dev/hosts/durable/orchestrator_board, priority-dev/hosts/durable/board_wake, priority-dev/core/policy_execution, priority-dev/src/priority/reading, priority-dev/agents]
  rule: "The host sets the sender and the role of each message. No message waits for a reading, and no count drops one."
delivers:
  capability: "An orchestrator can always reach each team lead of its ensemble, and the engineer reads the exchange in one thread."
  benefit: "A slow or failed reading stops no work, and a long run gets a digest."
  beneficiary: [developer, operator]
related:
  - "docs/plans/openrig-borrowings/epic-E0-design.md"
  - "docs/architecture/designs/openrig-borrowings/contracts.md"
---

# ADR-0065: lead threads, roles, and no count limits

## Context

The engineer tested the host on 2026-12-28. A team lead finished its work and
stopped. The reading of that stop took 197 seconds against a limit of 180. The
host dropped the stop. The steer tool needs a reading, so the orchestrator used the
reading hash of another lead, and the gate refused it. An Allow press ran the same
check.

The orchestrator had the board address of the lead. Its prompt keeps the board for
blockers, and the text of `board_post` does not say that a post wakes a lead. The
prompt of a team lead says that a board post is never an instruction.

## Decision

**Ensemble.** An ensemble is one orchestrator and its team leads.

**Lead thread.** The host opens one thread for each team lead at its start. The
thread holds each message of the orchestrator to that lead, each report of the
lead, and the last response of each stop. The host posts the last response itself.
So the record does not depend on what a model remembers.

**Who may instruct whom.** The host knows the author of each message, and it tells
the receiver the role of the author.

| From | To | The message is |
|---|---|---|
| The engineer | Any agent | An instruction |
| The chief orchestrator | A co-orchestrator | An instruction |
| An orchestrator | A team lead of its ensemble | An instruction |
| A team lead | Its orchestrator | A report or a request |
| A team lead | A team lead of its ensemble | Coordination |
| An orchestrator | A co-orchestrator, or a lead of another ensemble, that it does not direct | Coordination |

Coordination can give facts, ask for help, and agree on order. It never changes a
plan. A team lead that wants to change its plan asks its own orchestrator in its
lead thread, and it waits for that answer before it acts on the change.

No message grants a secret or a repo. The grant rule of ADR-0059 stays.

**Steer.** `steer_team_lead` takes the name of the lead and the text. It posts to the
lead thread and sends the same text to the lead. It starts a stopped lead first.
The model passes no reading hash. Each steer has its own id from its tool call, so the
same words at a later stop are a new steer. The gate still decides each steer, and the answer
switch still turns replies off. The rules `stale-reading` and `steer-too-long` go.

**Stop.** The host gives the last response to the orchestrator at once. The reading
follows on its own. A reading that is late or that fails is marked so, and it holds
no message. Only a reading that says that the lead waits on the engineer holds a
board wake.

**Rolling digest.** The reader folds each new part of a session into one digest
while the lead works. A stop adds only the last part. A run that fits keeps the
full brief for its assessment. A longer run uses the digest, the request, the last
steps, and the final reply. The reading has no size limit and no total time limit.
One model call can time out, and the reader tries it again.

**No count limits.** These go: 50 orchestrator wakes a day, 10 board steers an hour
for one lead, 30 board calls a minute for one lead, 4000 characters for a steer,
8000 characters for a post, and the default of 5 co-orchestrators. The queue time
of a board call no longer counts against its time.

**One turn takes all that waits.** A busy agent gets every waiting message together
in its next turn. The number of messages then does not set the number of turns.

These stay, because they are no limit on normal work:

- The run of an agent ends after 5 identical refused calls in a row.
- An optional cost target, and a number of co-orchestrators that the engineer sets.
- The time limit of one model call, and the limits of Telegram and of a model.

## Consequences

- **Positive:** a message to a lead needs its name only.
- **Positive:** the page shows the whole exchange in one thread.
- **Constraint introduced:** only the host sets the role of an author.
- **Negative:** two agents can write to each other without end, and that costs
  money. A cost target is the only stop, and it comes with `chief-orchestrator`.
- **Negative:** the digest calls a model while a lead works.
- **Negative:** nobody measured the store at 10,000 messages an hour. Slice 4 of that program does.
- **Negative:** the assessment of a long run is new. In November a digest scored
  0.453 against 0.498 for the full brief on 56 stops, and that gap can be chance.

## Value delivered

- **New capability:** an orchestrator that always reaches its ensemble.
- **Benefit:** the engineer sees who told whom what, and a failed reading stops no
  work.
- **Beneficiary:** the engineer as developer and as operator.

## Maps to

The modules in the frontmatter. `docs/plans/openrig-borrowings/epic-E0-design.md`
holds the slices.
