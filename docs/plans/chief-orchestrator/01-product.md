# Product: chief-orchestrator

Grounded in `docs/architecture/designs/chief-orchestrator/intent.json`, ADR-0061,
and ADR-0062. The facts come from reading the code. No live host ran. No code of
this design exists.

Three things come first. You finish the board program (`priority-dev-board`,
slices 26 to 38). `openrig-borrowings` finishes the grant rule. You review what
is built, and only then does this plan start.

## Problem

- One orchestrator holds every goal. It cannot start another one.
- No orchestrator can address another one, or a team lead of another one.
- Only a board post that names `/root` wakes an orchestrator, and one does.
- No record names its orchestrator, so a second one would mix items and team leads.
- A second orchestrator would post on its board with no steer gate.
- You have one list of items, with no list to read and no due date.
- Team leads cannot use the CoBuilder skills.

## Success metric

In one live run with the chief and two co-orchestrators on one Durable host:

- Each answer of yours reaches the orchestrator that asked. Target: every answer.
- No new team lead gets a secret or a repo that its start message does not name.
  Target: none.
- Every open decision of the three orchestrators shows in one list. Target: all.

The tests of each slice check these. The live run of slices 6 and 7 measures the
first one.

## Announcement: the blog post before the feature

You now talk to one chief orchestrator. Give it a second goal, and it proposes a
co-orchestrator on a start card. Confirm the card, and the new one runs its own
team leads in the same host. Your orchestrators post to each other on the Board.
One page holds what you must decide, what you can read, and who is working. Set a
cost target on a goal, and the goal stops there. Your team leads follow the
CoBuilder method, and they wait for you at each gate.

## Screens

`interaction-design.md` holds each screen and state. No mockup exists yet.

| Screen | What you do there | Slices |
|---|---|---|
| Chief page | Read the inbox and talk to one orchestrator. It opens on the chief | 2, 9 |
| Inbox lists | Decide, read, working, reminders, and handled | 10, 13 to 15 |
| Views | Read each orchestrator, each team lead, and each board | 9, 12 |
| Start card | Check each name, then confirm or reject | 2, 5 |
| Settings | Set the number of co-orchestrators and the wake cap | 17 |
| Cost target | Set it on a goal, and see the spend | 18, 19 |

## Questions for this gate

Each has a proposal. With no answer, nothing moves past this gate. The plan
follows each proposal.

1. **What is one goal for a cost target?** The chief holds many goals and no
   record separates them. Proposal: one co-orchestrator, or one team lead of the
   chief.
2. **May a co-orchestrator reuse the names on its card later?** Under the target
   grant rule, a second team lead after a stop needs your press for a secret.
   Proposal: no. Keep the target rule.
3. **What happens to a cost target when the provider reports no price?** The host
   cannot then count. Proposal: it stops the goal as at the target, and says why.
4. **Who ends a co-orchestrator?** Proposal: it calls `finish_goal`. Code accepts
   the call only with no running team lead and no open item. You can stop it at
   any time.
5. **Should a due reminder keep the studio awake?** Board epic E9 stops an idle
   studio. Proposal: no. The reminder fires at the next start of the studio.
6. **Should every question of a team lead wait for you?** Today the orchestrator
   may answer a team lead. Proposal: no. Only an Engineer question waits, and each
   CoBuilder gate raises one.

## Out of scope

- A second Durable host, a second store, a pipe, or a new transport.
- A co-orchestrator that starts another one.
- A team lead that writes on the board of another orchestrator.
- A policy file or an answer switch for each orchestrator.
- The portfolio, which another branch builds.
- The `cobuilder-memory` mod and the Claude Code mods in the CoBuilder kit.
