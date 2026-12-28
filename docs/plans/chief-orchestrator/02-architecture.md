# Architecture: chief-orchestrator

Grounded in `contracts.md` of the design, ADR-0061, ADR-0062, the board plans for
E8 and E9, and the host code. Where this text and `contracts.md` differ, this text
applies. All paths start at `priority-dev/hosts/durable/`, unless they start with
`priority-dev/`.

## The base

The plan starts from the end of board E8 and board E9.

| The base gives | What this plan does with it |
|---|---|
| Agent prompts `orchestrator.md` and `team_lead.md`, built at each start, with a test of the tools that they name | A chief part and a co-orchestrator part, each with its own tools |
| `raise_blocker {to?, problem, tried, need}`, and a reply that wakes the lead that asked | `to: engineer`, and replies across families |
| `coding_harness/` with each Pi fact | No new Pi fact in the host. The kit is for the Pi agent template |
| `team_lead_machine/`, `--team-leads local` with `--sandbox` | Each orchestrator uses the one machine of the host |
| The host starts with the studio | Every orchestrator comes back at each start |
| An Allow press starts a stopped lead | The owner check, `noRestart`, and the cost check run first |
| `keep_awake/` with `mustStayAwake` | Its signs count every orchestrator and team lead |
| One command opens the page over a tunnel (planned) | The one page holds every orchestrator |
| The deploy, host, and start scripts of the studio (built) | The kit goes through the first two |
| `--sandbox-ro`, the agent template, and the deploy script | The kit needs no new bind code |

`openrig-borrowings` slices 6 to 11 give the finished grant rule, the press for a
grant, and the fences around the files of the host. Its slices 20 and 21 give item
kinds and closed records. Its slice 13 wakes a stopped lead on a steer, and tells
the orchestrator when a post names one. It also marks each process, so that a stop
can end it. Its slice 17 gives the
shared config file, and slice 18 the repo list in it.

## The grant of a co-orchestrator

The engineer decided the rule on 2026-12-27. Slices 6 to 8 of
`openrig-borrowings` build its parts:

- A new team lead gets a secret or a repo with no press only when the message
  that started the turn names it.
- Each other case waits for a press of the engineer, also `/allow <code>` on
  Telegram.
- A forwarded message or a bot message is never his input.

| Start of a co-orchestrator | Its starting message | What the first turn can give with no press |
|---|---|---|
| A card that you confirm | Code writes it as your input: the goal, then the repo and secret names of the card | Those names only |
| A rule of yours (slice 22) | Code writes it as `priority.rule_start`: the goal, then the names of the rule | Those names only |

The goal text comes from a model. Code refuses a proposal whose goal holds
`secret:`, `repo:`, or a `Check:` line. It also makes the goal inert in the start
message. The card shows every name before the Confirm button.

The built check already reads one conversation, so it serves each orchestrator.
Your message to an orchestrator can name a secret. A stop, a board post, a
follow-up, or a tool result cannot. Secrets stay central: one vault serves every
orchestrator. The one set of names that you typed only sets the words on an item:
"you named it before".

**Accepted gaps.** A misled orchestrator can reply to a team lead that already
holds a secret, while the answer switch is on. Text that arrives during a turn can
misuse a name that the starting message gives.

## Fit

| Module | Role at the base | Change |
|---|---|---|
| `goal_delivery/` | Start key is the task and name. `openrig-borrowings` adds the held start | Each key and record gains the owner |
| `orchestrator_registry/` (new) | None | The record of each co-orchestrator, and the one owner helper |
| `orchestrator_start/` (new) | None | Proposal tool, start card, confirm, restore, stop |
| `board_targets/` (new) | None | Board targets, the directory tool, name resolution |
| `chief_inbox/` (new) | None | Builds the five lists from records, keeps due dates |
| `stuck_follow_up/` (new) | None | Next check, one follow-up, then an item |
| `cost_target/` (new) | None | Counts the spend and stops a goal |
| `rules_file/` (new) | None | Reads the Rules file |
| `host_config/` (`openrig-borrowings`) | Models and repos of the config file | Gains the optional number of co-orchestrators |
| `engineer_question/` (new) | None | An item for the engineer, and his answer to the team lead |
| `priority-dev/cobuilder_kit/` (new) | None | A build step that writes the CoBuilder kit |
| `team_lead_oversight/` | One orchestrator | Each tool reads its owner from the calling conversation |
| `orchestrator_board/`, `board_wake/`, `team_lead_board/` | One family | One family for each orchestrator |
| `keep_awake/` | One orchestrator | Every orchestrator |
| `engineer_channels/`, `conversation_view/`, `board_view/`, `telegram_delivery/` | One conversation | Every orchestrator |

## Boundary edges

- Each new host package imports `priority-dev/core` for types and the policy only.
- `priority-dev/cobuilder_kit` reads `plugins/` and `shared/` as source. The
  `priority-dev` boundary record forbids those paths. Change it with slice 24: the
  kit build alone may read plugin folders.
- Slice 25 adds one rule to `priority-dev/core/policy_execution`. Run
  `npm run sync-core`.
- The host reads Board documents `BoardMembers` and `BoardFamilies`, and never
  writes them. Board does not export them.

## Endpoints

Each route needs the page token.

| Route | Change | Slices |
|---|---|---|
| `POST /api/start-card` (new) | `{ cardId, hash, decision, costTargetUsd? }` | 2, 20 |
| `POST /api/orchestrator/stop` (new) | `{ orchestratorId }` | 6 |
| `GET /api/state?orchestrator=<id>` | Adds `orchestrators`, and the messages of the chosen one | 1, 2, 11, 20 |
| `POST /api/answer` | Takes `orchestratorId` for a free message. The host refuses an unknown one | 11 |
| `POST /api/item` | The host takes the owner from the item | 3 |
| `GET /api/conversations`, `GET /api/conversation/<id>` | One view for each orchestrator and team lead | 11 |
| `GET /api/inbox` (new) | The five lists, for every orchestrator | 12 |
| `POST /api/inbox/due` (new) | Due date, reminder, snooze, read mark | 15, 16 |
| `GET /api/board?orchestrator=<id>`, `GET /api/board/thread/<id>` | The board of each orchestrator | 14 |
| `POST /api/settings` | Also saves `limits` to the config file | 19 |
| `POST /api/cost-target` (new) | `{ orchestratorId or childId, usd or null }` | 20 |

## Data

| Data | Holds | Writer |
|---|---|---|
| `priority.orchestrators` (new) | One record for each co-orchestrator | Host |
| `priority.start_cards` (new) | Each open and closed start card | Host |
| Team lead record, attention item, held start, held post, held steer, start record, wake entry | Gain `orchestratorId`. Absent reads as the chief | Host |
| `priority.inbox_marks` (new) | Due, reminder, snooze, and read times | Web gateway |
| `priority.yaml`, the shared config file (`openrig-borrowings`) | Gains `limits.max_orchestrators`, which is optional | Web gateway and the engineer |
| `<store>.rules.json` (new) | The Rules file | The engineer only |

One Durable host and one SQLite store hold all of it.

## Flow

1. **Start.** The chief proposes. Code saves a card and shows it. A confirm makes
   a conversation and its record in one commit, gives it board targets, and sends
   the start message. A second confirm starts nothing.
2. **Run.** A stop of a team lead goes to its owner. A steer, a restart, a
   transcript, and an inspection reach the own team leads only.
3. **Post.** `board_post` with `to` passes the steer gate. Code resolves each name
   to a conversation in the commit of the post.
4. **Ask.** Each item names its owner. A press or an answer goes to that owner.
   The answer to an Engineer question goes to the team lead as typed, and the
   owner gets one note. No model picks the target.
5. **Stop.** You stop a co-orchestrator, or a goal reaches its cost target. The
   host stops the running turns and the team lead processes.
6. **Sleep and start.** The studio stops when no orchestrator or team lead needs
   it. At the next start, the host restores each open orchestrator before it runs
   a turn.

## External

| System | What this plan uses | State of the check |
|---|---|---|
| Board 0.13.0 | `grantParticipation`, `board_id`, addresses | Read in the package code. No call ran |
| Durable 1.8.0 | `createConversation` with `agent` and `init`, `Conversation.abort`, `UsageDoc` | Read in the type files. No call ran |
| Pi | A local package in the agent template | Read in the Pi 1.10.0 documents. Not run |
| Telegram | One chat for every orchestrator, `/confirm`, 24 hours of held updates | Not run |
| Lightning studio | 4 CPUs for every orchestrator and team lead | Not measured (slice 5) |

## Checks that can change the design

- Slice 2: one host must answer for two orchestrators while one of them runs a
  long turn. The design aborts if it cannot.
- Slice 4: a lead that restarts after a studio stop must still have its Pi
  packages.
- Slice 5: the report says how many co-orchestrators the studio carries. No default
  number exists, so you decide from the report whether to set one.
- Slice 8: a board target of an orchestrator must give its team leads no write
  right. The design aborts if it does.
- Slice 9: a participant names a seat of another family, and the wake reaches it.

## New glossary terms

`Start message`, `Orchestrator record`, `Owner`, `Working list`, `Role part`, and
`Kit manifest`. Add each to `DDD-VOCABULARY.md` with its slice.

## Open after approval: where the chief runs

The engineer, on 2026-12-28, after the approval: the process of the chief
orchestrator ought to run in an environment that is guaranteed to be always up.

This plan and ADR-0061 put every orchestrator in one host on the studio, and
ADR-0057 stops an idle studio. While the studio is stopped, the Telegram bot does
not answer. ADR-0061 also excludes a second host. So the requirement needs a
design change before slice 1: move the whole host to an always-on machine, or
move the host and keep the team leads on the studio.
