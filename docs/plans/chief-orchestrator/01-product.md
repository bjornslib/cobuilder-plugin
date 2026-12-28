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
One page holds what you must decide, what you can read, and who is working. One
config file holds your repos, models, and limits, for every host. The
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
| Settings | Limit the co-orchestrators, if you want to. The tab writes it to the config file | 19 |
| Cost target | Set it on a goal, and see the spend | 20, 21 |

## Decisions

The engineer decided each of these on 2026-12-27.

1. **One goal for a cost target** is one co-orchestrator, or one team lead of the
   chief.
2. **Grant rule.** A new team lead gets a secret or a repo with no press only when
   the message that started the turn names it. A confirmed card or a rule of yours
   is that message for a new co-orchestrator. Each other case waits for a press.
3. **No price from the provider** stops the goal as at its target, and says why.
4. **A co-orchestrator ends** when it calls `finish_goal` with no running team lead
   and no open item. You can stop it at any time.
5. **A due reminder** does not keep the studio awake. It goes at the next start.
6. **A plain question of a team lead** does not wait for you. Only an Engineer
   question waits, and each CoBuilder gate raises one.
7. **A studio stopped for more than 24 hours** loses the Telegram messages sent to
   it. You accept this. You start the studio sooner, or send the message again.
8. **Repos and models.** One shared config file holds the repo list and the default
   models. The start card of a co-orchestrator sets its repo and both models. No
   slice changes its models after its start.

The engineer decided these on 2026-12-29 (ADR-0065):

9. **No upper limits of our own.** The wake cap is gone. The number of
   co-orchestrators has no default. A number or a cost target applies only when you
   set it.
10. **Who may instruct.** The chief instructs the co-orchestrators, and each
    orchestrator instructs its ensemble. Every other post is coordination.

Two gaps of the grant rule are accepted risks. A misled orchestrator can reply to
a team lead that holds a secret, while the answer switch is on. Text that arrives
during a turn can misuse a name that the starting message gives.

## Out of scope

- A second Durable host, a second store, a pipe, or a new transport.
- A co-orchestrator that starts another one.
- A team lead that writes on the board of another orchestrator.
- A policy file or an answer switch for each orchestrator.
- A second studio.
- The portfolio of ADR-0055, which is a separate program.
- The `cobuilder-memory` mod and the Claude Code mods in the CoBuilder kit.
