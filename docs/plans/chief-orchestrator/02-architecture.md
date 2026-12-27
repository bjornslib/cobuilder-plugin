# Architecture: chief-orchestrator

Grounded in `contracts.md` of the design, ADR-0061, ADR-0062, and the host code.
Where this text and `contracts.md` differ, this text applies. All paths start at
`priority-dev/hosts/durable/`, unless they start with `priority-dev/`.

## What is built first

| Needed | What it gives | Needed by |
|---|---|---|
| Board epics E8 and E9, slices 26 to 38 | Role prompts, `raise_blocker`, the coding harness adapter, the team lead machine | See `04-slices.md` |
| `openrig-borrowings` slices 1 to 5 | The finished grant rule, the grant press, lead isolation | Before slice 2 |
| Its slices 8, 15, 16 | Mark and stop, item kinds, closing reasons | Slices 3, 4, 10, 23 |
| Its slices 12, 18, 20, 21 | Web settings, day report, own session, figures | Slices 12, 13, 17 to 19 |

Another author writes `openrig-borrowings` while this plan is written, so
check its slice numbers again. Its slice 1 brings the built grant code to the
board branch. Board epics E8 and E9 change the same host files.

## The grant of a co-orchestrator

The plan builds on the target rule that ADR-0059 proposes. Slices 1 and 2 of
`openrig-borrowings` build it:

- A new team lead gets only what the start message of the turn names.
- Each other case waits for a press of the engineer.
- A forwarded message or a bot message is never his input.

| Start of a co-orchestrator | Its start message | What the first turn can give |
|---|---|---|
| A card that you confirm | Code writes it as your input: the goal, then the repo and secret names of the card | Those names only |
| A rule of yours (slice 20) | Code writes it as `priority.rule_start`: the goal, then the names of the rule | Those names only |

The goal text comes from a model. Code refuses a proposal whose goal holds
`secret:`, `repo:`, or a `Check:` line. It also makes the goal inert in the start
message. The card shows every name before the Confirm button.

A later turn follows the same rule. Your message to that orchestrator can name a
secret. A stop, a board post, a follow-up, or a tool result cannot. The request
then waits as an item of that orchestrator.

Secrets stay central: one vault serves every orchestrator. A post can ask a team
lead of another orchestrator to use its access, and that wake needs no press. You
chose this. Under the target rule, no stored set of names starts a team lead. A
new team lead that needs the access of another orchestrator waits for a press.
The one set of names only sets the words on the item: "you named it before".

## Fit

| Module | Role today | Change |
|---|---|---|
| `goal_delivery/held_start.ts` (openrig slice 2) | One held start by task and name | The key and the record gain the owner |
| `orchestrator_registry/` (new) | None | The record of each co-orchestrator, and the one owner helper |
| `orchestrator_start/` (new) | None | Proposal tool, start card, confirm, start message, stop |
| `board_targets/` (new) | None | Board targets, the directory tool, name resolution |
| `chief_inbox/` (new) | None | Builds the five lists from records, keeps due dates |
| `stuck_follow_up/` (new) | None | Next check, one follow-up, then an item |
| `cost_target/` (new) | None | Counts the spend and stops a goal |
| `rules_file/` (new) | None | Reads the Rules file |
| `engineer_question/` (new) | None | An item for the engineer, and his answer to the team lead |
| `priority-dev/cobuilder_kit/` (new) | None | A build step that writes the CoBuilder kit |
| `team_lead_oversight/` | One orchestrator | Each tool reads its owner from the calling conversation |
| `orchestrator_board/`, `board_wake/`, `team_lead_board/` | One family | One family for each orchestrator |
| `engineer_channels/`, `conversation_view/`, `board_view/`, `telegram_delivery/` | One conversation | Every orchestrator |

## Boundary edges

- Each new host package imports `priority-dev/core` for types and the policy only.
- `cobuilder_kit` reads `plugins/` and `shared/` as source. The boundary record
  forbids a `plugins/<other>/` path in this context. Change the record with slice
  22: the kit build alone may read plugin folders.
- Slice 23 adds one rule to `priority-dev/core/policy_execution`. Run
  `npm run sync-core`.
- The host reads Board documents `BoardMembers` and `BoardFamilies`, and never
  writes them. Board does not export them.

## Endpoints

Each route needs the page token.

| Route | Change | Slices |
|---|---|---|
| `POST /api/start-card` (new) | `{ cardId, hash, decision, costTargetUsd? }` | 2, 18 |
| `POST /api/orchestrator/stop` (new) | `{ orchestratorId }` | 4 |
| `GET /api/state?orchestrator=<id>` | Adds `orchestrators`, and the messages of the chosen one | 1, 9, 18 |
| `POST /api/answer` | Takes `orchestratorId` for a free message. The host refuses an unknown one | 9 |
| `POST /api/item` | The host takes the owner from the item | 3 |
| `GET /api/conversations`, `GET /api/conversation/<id>` | One view for each orchestrator and team lead | 9 |
| `GET /api/inbox` (new) | The five lists, for every orchestrator | 10 |
| `POST /api/inbox/due` (new) | Due date, reminder, snooze, read mark | 13, 14 |
| `GET /api/board?orchestrator=<id>`, `GET /api/board/thread/<id>` | The board of each orchestrator | 12 |
| `POST /api/settings` | Adds `maxOrchestrators` and `wakeCap` | 17 |
| `POST /api/cost-target` (new) | `{ orchestratorId or childId, usd or null }` | 18 |

## Data

| Data | Holds | Writer |
|---|---|---|
| `priority.orchestrators` (new) | One record for each co-orchestrator | Host |
| `priority.start_cards` (new) | Each open and closed start card | Host |
| Team lead record, attention item, held start, held post, held steer, start record, wake entry | Gain `orchestratorId`. Absent reads as the chief | Host |
| `priority.inbox_marks` (new) | Due, reminder, snooze, and read times | Web gateway |
| `<store>.settings.json` | Gains `maxOrchestrators` and `wakeCap` | Web gateway |
| `<store>.rules.json` (new) | The Rules file | The engineer only |

One Durable host and one SQLite store hold all of it.

## Flow

1. **Start.** The chief proposes. Code saves a card and shows it. A confirm makes
   a conversation and a record, gives it board targets, and sends the start
   message. A second confirm starts nothing.
2. **Run.** A stop of a team lead goes to its owner. A steer, a restart, a
   transcript, and an inspection reach the own team leads only.
3. **Post.** `board_post` with `to` passes the steer gate. Code resolves each name
   to a conversation in the commit of the post.
4. **Ask.** Each item names its owner. A press or an answer goes to that owner.
   No model picks the target.
5. **Stop.** You stop a co-orchestrator, or a goal reaches its cost target. The
   host stops the running turns and the team lead processes.

## External

| System | What this plan uses | State of the check |
|---|---|---|
| Board 0.13.0 | `grantParticipation`, `board_id`, addresses | Read in the package code. No call ran |
| Durable 1.8.0 | `createConversation`, `Conversation.abort`, `UsageDoc` | Read in the type files. No call ran |
| Pi | `get_session_stats` through openrig slice 21, `pi install` | Not run |
| Telegram | One chat for every orchestrator, `/confirm` | Not run |

## Checks that can change the design

- Slice 2: one host must answer for two orchestrators while one of them runs a
  long turn. The design aborts if it cannot.
- Slice 6: a board target of an orchestrator must give its team leads no write
  right. The design aborts if it does.
- Slice 7: a participant names a seat of another family, and the wake reaches it.
- Slice 24: `pi install` writes under `PI_CODING_AGENT_DIR`.

## Differences from `contracts.md`

- `propose_orchestrator` carries no cost target. Only you set it, on the card.
- The chief gets the tool `stop_orchestrator`. The contract names no tool for a
  stop by the chief.
- A co-orchestrator gets the tool `finish_goal` (question 4).

## Proposed glossary terms

`Start message`, `Orchestrator record`, `Owner`, `Working list`, and
`Kit manifest`. Add each to `DDD-VOCABULARY.md` with its slice.
