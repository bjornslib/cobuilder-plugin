# Product: chief-orchestrator

Grounded in `docs/architecture/designs/chief-orchestrator/intent.json`, ADR-0061,
and ADR-0062. The facts come from reading the code. No live host ran for this
plan. No code of this design exists.

The plan starts where board E8 and board E9 finish. Each agent then starts from a
prompt, a team lead can raise a blocker, and the team runs on the studio with your
laptop closed. `openrig-borrowings` finishes the grant rule. You review what is
built, and only then does this plan start.

## Problem

- One orchestrator holds every goal. It cannot start another one.
- No orchestrator can address another one, or a team lead of another one.
- Only a board post that names `/root` wakes an orchestrator, and one does.
- No record names its orchestrator, so a second one would mix items and team leads.
- A second orchestrator would post on its board with no steer gate.
- You have one list of items, with no list to read and no due date.
- Team leads cannot use the CoBuilder skills.

## Success metric

In one live run with the chief and two co-orchestrators on the studio:

- Each answer of yours reaches the orchestrator that asked. Target: every answer.
- No new team lead gets a secret or a repo with no press, unless the message that
  started the turn names it. Target: none.
- Every open decision of the three orchestrators shows in one list. Target: all.
- After a studio stop and start, each open co-orchestrator is back. Target: all.

The tests of each slice check these. The live runs of slices 4, 8, and 9 measure
the first and the last.

## Announcement: the blog post before the feature

You now talk to one chief orchestrator. Give it a second goal, and it proposes a
co-orchestrator on a start card. Confirm the card, and the new one runs its own
team leads on your studio. Your orchestrators post to each other on the Board.
One page holds what you must decide, what you can read, and who is working. The
studio sleeps when nothing needs it, and every orchestrator comes back with it.
Set a cost target on a goal, and the goal stops there. Your team leads follow the
CoBuilder method, and they wait for you at each gate.

## Screens

`interaction-design.md` holds each screen and state. No mockup exists yet.

| Screen | What you do there | Slices |
|---|---|---|
| Chief page | Read the inbox and talk to one orchestrator. It opens on the chief | 2, 11 |
| Inbox lists | Decide, read, working, reminders, and handled | 12, 15 to 17 |
| Views | Read each orchestrator, each team lead, and each board | 11, 14 |
| Start card | Check each name and model, then confirm or reject | 2, 7 |
| Settings | Set the number of co-orchestrators and the wake cap | 19 |
| Cost target | Set it on a goal, and see the spend | 20, 21 |

## Questions for this gate

Each has a proposal. With no answer, nothing moves past this gate. The plan
follows each proposal.

1. **What is one goal for a cost target?** The chief holds many goals and no
   record separates them. Proposal: one co-orchestrator, or one team lead of the
   chief.
2. **Which grant rule?** This is question 3 of `openrig-borrowings`, so one answer
   settles both. Proposal: a new team lead gets a secret or a repo with no press
   only when the message that started the turn names it. A confirmed card or a
   rule of yours is that message for a new co-orchestrator. The alternative is a
   press for each such team lead. Then each team lead of a co-orchestrator, also
   of a rule-started one, waits for a press. Neither form stops a misled
   orchestrator that replies to a lead that holds a secret, while the answer
   switch is on.
3. **What happens to a cost target when the provider reports no price?** The host
   cannot then count. Proposal: it stops the goal as at the target, and says why.
4. **Who ends a co-orchestrator?** Proposal: it calls `finish_goal`. Code accepts
   the call only with no running team lead and no open item. You can stop it at
   any time.
5. **Should a due reminder keep the studio awake?** Board E9 stops an idle studio.
   Proposal: no. The reminder goes at the next start of the studio.
6. **Should every question of a team lead wait for you?** Today the orchestrator
   may answer a team lead. Proposal: no. Only an Engineer question waits, and each
   CoBuilder gate raises one.
7. **What about messages to a studio that is stopped for more than 24 hours?**
   Telegram keeps an update for 24 hours at most. The studio never reads an older
   one. A card that you confirm by `/confirm` then stays open. Proposal:
   accept this in this program. Start the studio within 24 hours, or send the
   message again. The board program owns any relay outside the studio.
8. **Which repos and models does an orchestrator use?** Proposal: the Settings
   page holds one shared repo list and the default models. The start card of a
   co-orchestrator sets its repo, its orchestrator model, and its team lead model.
   The other choice is a repo list and model settings for each orchestrator. No
   slice changes the models of a co-orchestrator after its start.

## Out of scope

- A second Durable host, a second store, a pipe, or a new transport.
- A co-orchestrator that starts another one.
- A team lead that writes on the board of another orchestrator.
- A policy file or an answer switch for each orchestrator.
- A second studio.
- The portfolio of ADR-0055, which is a separate program.
- The `cobuilder-memory` mod and the Claude Code mods in the CoBuilder kit.
