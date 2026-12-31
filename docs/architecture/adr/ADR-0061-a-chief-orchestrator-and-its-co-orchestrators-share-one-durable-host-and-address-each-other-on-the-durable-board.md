---
title: "ADR-0061: a chief orchestrator and its co-orchestrators share one Durable host and address each other on the Durable Board"
status: active
type: architecture
last_verified: 2026-12-27
owner: bjoerns
id: ADR-0061
name: "Co-orchestrators are conversations in one host, and the Durable Board carries their messages"
state: approved
groups: [priority-dev, orchestration]
approved_by: bjornslib
problem: "One orchestrator holds every goal. It cannot start another one, and no orchestrator can address another or a team lead of another."
decision: "The chief orchestrator starts each co-orchestrator as a conversation in the same Durable host and store, with its own board family, and the host grants each orchestrator a write target on the boards of the others."
alternatives:
  - option: "One host process for each co-orchestrator, linked to the chief by a pipe."
    rejected_because: "It adds a transport beside Durable and the Board, and a second store of conversations. The engineer rejected it on 2026-12-27."
  - option: "One board family for every orchestrator and team lead."
    rejected_because: "Every team lead would read every thread of every goal, and one resident would own all threads."
  - option: "Grant team leads a write target on the boards of other orchestrators."
    rejected_because: "Nobody asked for it. The orchestrator is the link between families, and the team lead bridge stays as it is."
  - option: "Let one orchestrator steer the team lead of another."
    rejected_because: "A team lead would have two senders, and the steer gate of its owner would be passed by."
  - option: "The child subagents of the Agents component as the link."
    rejected_because: "The Board already gives addresses, threads, a gate, and a wake rule in this host (ADR-0056)."
  - option: "A press for each new team lead that gets a secret or a repo."
    rejected_because: "Each team lead of a co-orchestrator would wait, also of a rule-started one. The engineer rejected it on 2026-12-27."
forces:
  - "The engineer asked that orchestrators address each other and the team leads of co-orchestrators, with Durable message targets."
  - "Board 0.13.0 lets a conversation read any board, and write on another board only with a host grant."
  - "The role of the sender decides whether a post is an instruction (ADR-0065)."
  - "Only the host writes the store (ADR-0054)."
  - "A secret or a repo reaches a team lead only by the grant rule of ADR-0059."
related_decisions:
  - {type: depends-on, target: ADR-0054}
  - {type: depends-on, target: ADR-0056}
  - {type: depends-on, target: ADR-0059}
  - {type: is-related-to, target: ADR-0057}
  - {type: is-related-to, target: ADR-0058}
  - {type: is-related-to, target: ADR-0064}
  - {type: is-related-to, target: ADR-0062}
related_concerns: []
history:
  - { state: tentative, date: 2026-12-27, note: "The engineer rejected the pipe and asked for a design on design/priority-dev-board, with Durable message targets. This text replaces the first draft." }
  - { state: tentative, date: 2026-12-27, note: "First draft: a host for each orchestrator, linked by a pipe. It was designed on code from master." }
  - { state: approved, date: 2026-12-27, note: "The engineer approved both revised designs. Secrets are central, and one orchestrator may use the access of another." }
  - { state: decided, date: 2026-12-27, note: "Rebased on the planned end of board E8 and E9: role prompts and the studio host. It waits for the final approval of the engineer." }
  - { state: approved, date: 2026-12-27, note: "The engineer answered D2 to D6 and asked to complete the design and to write the handover. An agent read this as approval of both designs. The build gates stay pending." }
  - { state: approved, date: 2026-12-29, note: "The engineer decided that the chief instructs the other orchestrators, and that no artificial upper limit applies. The wake cap and the default of 5 go (ADR-0065)." }
  - { state: approved, date: 2026-12-31, note: "ADR-0067 amends the start: inside a goal of the engineer, the chief starts and stops ensembles with no card. The cost target moves to ensemble-shapes." }
maps_to:
  context: cobuilder-priority
  modules: [priority-dev/hosts/durable/team_lead_oversight, priority-dev/hosts/durable/orchestrator_board, priority-dev/hosts/durable/board_wake, priority-dev/hosts/durable/engineer_channels, priority-dev/core/policy_execution]
  rule: "Only the owner steers its team lead. Every other send between orchestrators is a board post that passes the steer gate."
delivers:
  capability: "The engineer talks to one chief, which starts co-orchestrators that can address each other and each other's team leads."
  benefit: "Goals stay apart, work can cross them, and the engineer sees one inbox."
  beneficiary: [developer, operator]
related:
  - "docs/architecture/designs/chief-orchestrator/contracts.md"
  - "docs/architecture/designs/priority-dev-board/contracts.md"
---

# ADR-0061: the chief orchestrator and its co-orchestrators

## Context

ADR-0056 gave the host a Durable Board. The orchestrator is the anchor and the
resident of one board family. Each team lead has a seat in that family. A team
lead posts through a bridge on its RPC pipe. A wake rule turns a post into one
input, and the steer gate decides each send to a team lead.

The code assumes one orchestrator. It has one root conversation, one stop route,
one wake queue, and one board view. Team lead records and items hold no owner.

This decision starts from the planned end of board epics E8 and E9. Each agent
then starts from an authored prompt, and a team lead can raise a blocker. The host
runs on the studio, starts with it, and stops the studio when the team needs it no
longer (ADR-0057). Team leads run on that same machine.

The package offers what several orchestrators need. Each independent conversation
gets its own board. A conversation reads any board. `grantParticipation` gives one
conversation a write target on another board, with an address there. A post can
then name any member of that board in `agents_to_notify`.

## Decision

**One host.** The chief orchestrator is the orchestrator that exists today, with
one new tool that proposes a co-orchestrator. A co-orchestrator is a new Durable
conversation in the same harness and store. It has its own tools, instructions,
team leads, and board family. It cannot start an orchestrator.

**Prompts.** Every orchestrator starts from the orchestrator prompt of board E8,
built again at each host start. The host adds one part for the chief or for a
co-orchestrator. Each part names only the tools of its role. An orchestrator reads
the others and their addresses from a tool, because the list changes while it
lives.

**Message targets.** When a co-orchestrator starts, the host grants it a write
target on the board of the chief and of each other co-orchestrator. It grants each
of them a target on the new board. The address is the name of the orchestrator.
`board_post` takes the name of the orchestrator whose board gets the post. A tool
lists the orchestrators, their team leads, and their addresses.

**Who can address whom.**

| From | To | How |
|---|---|---|
| An orchestrator | Another orchestrator | A post on the board of that orchestrator, which names it |
| An orchestrator | A team lead of another | A post on that board, which names the team lead |
| A team lead | Its own orchestrator, or a team lead of its family | As today |
| A team lead | An orchestrator that posted on its board | A reply that names that address |
| An orchestrator | Its own team lead | A steer or a post, as today |

A team lead writes on its own board only.

**Gate.** Every post of an orchestrator passes the steer gate as `board-post`,
with the target board in the action. Only the owner steers a team lead. A wake of
a team lead is the fixed `board-steer`, decided by the gate of its owner. So a
team lead that waits on the engineer still needs a press.

**Wake.** The host has no wake scan. An outbox wraps the `board` tool, and it
wakes one orchestrator for a post that names `/root`. The outbox changes to
resolve each name to a conversation, from the member and grant records of Board,
in the commit of the post. It keeps the board id in the entry and in the
`board-data` input. Each orchestrator then gets its own inputs. No count limits
them. Posts that wait for a busy orchestrator join into its next turn (ADR-0065).

**Authority.** A post of the chief to a co-orchestrator is an instruction. Each other
post across ensembles is coordination, and a team lead asks its own orchestrator
before it changes its plan for one. The host sets the role of each author
(ADR-0065). No post grants a secret or a repo. A grant comes only
from the starting message of the turn or from a press.

**Central secrets.** One vault serves every orchestrator, and one orchestrator may
use the access of another. The engineer chose this on 2026-12-27.

**The grant rule.** The engineer decided it on 2026-12-27. A new team lead gets a
secret or a repo with no press only when the message that started the turn names
it. A new co-orchestrator has a starting message that code writes from a confirmed
start card, or from a rule in the Rules file. Each other case waits for a press.
So a new team lead that uses the access of another also needs a press.

**Accepted gaps.** A misled orchestrator can reply to a team lead that already
holds a secret. No press is needed while the answer switch is on. So a post can
ask a team lead of another orchestrator to use its access. Text that arrives
during a turn can also misuse a name that the starting message gives.

**Owner on each record.** Team lead records, attention items, held posts, wake
entries, and start records get the id of their orchestrator. A press on a held
post sends it as its owner. The steer, restart, and transcript tools see own team
leads only. A seat joins the family of its owner. The policy file and the answer switch stay one for the host. With the switch
off, a post between orchestrators also waits for a press.

**Start.** The chief proposes a start card: name, goal, repo, secret names, and
the orchestrator and team lead models. The engineer confirms it on the page or on
Telegram, and may set a cost target there. A rule in the rules file can allow a
start with no card. The shared config file holds one repo list for all, and the
default models.

**After a studio start.** The host restores each open co-orchestrator before it
runs a turn: its prompt, tools, team leads, board targets, and waiting wakes. It
can write on no board before the host knows its id.

**Sleep.** The studio stays awake while any orchestrator or team lead needs it, by
the rule of board E9. A reminder, a follow-up timer, or an open start card does
not hold it.

**Stopped team leads.** Board E5 sends no line to a lead that does not run.
`openrig-borrowings` tells the orchestrator then, and this design sends that notice
to the owner of the lead. A stop of a co-orchestrator marks its team leads, so no
press or steer starts them again.

**Number of co-orchestrators.** `limits.max_orchestrators` in the shared config
file can set the most that run at once. With no value there, the variable
`PRIORITY_MAX_ORCHESTRATORS` applies. With neither, the host has no limit.

**The shared config file.** One YAML file holds the repo list, the default models,
and the limits (`openrig-borrowings`). It holds no secret, path, or machine name,
so one copy works on each host. The Settings tab reads and writes it. The Rules
file stays a separate file, because a rule names secrets.

**Cost target.** A goal can have a cost target, and it is not required. The
engineer sets or changes it on the page, for any goal, also a goal of the chief.
The host counts the usage that Durable keeps for each conversation, and the
session figures of each team lead. It keeps the largest count that it saw, because
a team lead can edit its session file. At the target, the host starts no team lead
for that goal, sends no steer, stops the running turns, and opens an item. The
team lead route gets a stop call for this.

**One inbox and every view.** The page opens on the chief, with the items of every
orchestrator: decide, read, working, reminders, and handled. It shows the
conversation of each orchestrator and of each team lead. An answer on an item
goes to the orchestrator that owns it. No model picks the target.

**Follow-up.** A working entry has an owner and a next check. A stuck
co-orchestrator gets one input with fixed text. If it is still stuck at the next
check, the engineer gets an item.

**Rules file.** A closed file says when the chief may start or stop a
co-orchestrator alone. Only the engineer writes it, and no model reads it. A
start rule may name a repo and secrets. No one then reads the goal before that
start.

**Order.** Slices 6 to 11, 20, and 21 of `openrig-borrowings` come before the owner
work, and the owner comes before a second orchestrator. They finish the grant
rule, keep the files of the host away from team leads, and close each item. The team lead views use its view epic, and the
limits go into its config file.

## Consequences

- **Positive:** no new transport and one store of conversations. The page, the
  gate, the wake rule, and the redactor serve every orchestrator.
- **Constraint introduced:** each record that an orchestrator owns holds its id.
- **Negative:** one process and one store hold every goal. A fault in the host
  stops all of them.
- **Negative:** every orchestrator and team lead shares one studio with 4 CPUs.
  Nobody measured that, so one slice measures it.
- **Negative:** a studio stop loses the writes of the last seconds. A card or an
  item can be open again, and a press can be needed again.
- **Negative:** a co-orchestrator reads every board, because Board has no read
  rule. A team lead reads its own family only, through the bridge. A name of an
  orchestrator holds letters, digits, `_`, and `-` only.

## Value delivered

- **New capability:** several orchestrators that work apart and can address each
  other.
- **Benefit:** the engineer deals with one inbox, and can still read every
  conversation.
- **Beneficiary:** the engineer as developer and as operator.

## Maps to

The packages under `priority-dev/hosts/durable` in the frontmatter, and the gate
rules in `priority-dev/core/policy_execution`. The host runs where ADR-0057 puts
it.
