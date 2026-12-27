# Contracts: chief-orchestrator

These are predictions. No code of this design exists. It builds on
`design/priority-dev-board` and its Board contracts (ADR-0056).

## Tools of an orchestrator

- `propose_orchestrator` (chief only): `{ name, goal, repo?, secrets?,
  teamLeadModel?, costTargetUsd? }`. It saves a start card and opens it for the
  engineer. It starts nothing.
- `orchestrator_directory`: the name, board id, goal line, and address of each
  orchestrator, and the address of each of its team leads.
- `board_post`: as today, with a new optional field `to`, the name of an
  orchestrator. With no `to`, the post goes to the own board.
- `board`: reads, as today. `board_id` reads the board of another orchestrator.
- `steer_team_lead`, `start_team_lead`: own team leads only.

## Board rules

| Rule | Value |
|---|---|
| Family | One for each orchestrator, with that orchestrator as anchor and resident |
| Address of an orchestrator on another board | `/root/<name>`, from `grantParticipation` |
| Write on another board | Orchestrators only, with the host grant |
| Team lead bridge | Unchanged. No `board_id`, so a team lead reads and writes its own board |
| Gate kind of a post | `board-post`, with `to` in the payload |
| Gate kind of a wake of a team lead | `board-steer`, decided for its owner |
| Wake of a team lead that holds a grant the writer lacks | ASK |
| Wake routing | Each name resolves to a conversation in the commit of the post |
| Wake inputs for each day | 50 for each orchestrator, as a setting. An item opens at the cap |
| Name of an orchestrator | Letters, digits, `_`, and `-` |

## Endpoints

Each needs the page token.

- `GET /api/state`: adds `orchestrators`, each with its team leads, state, next
  check, and cost.
- `GET /api/inbox`: the five lists, for all orchestrators.
- `POST /api/inbox/due`: sets or clears a due date, a snooze, or a reminder.
- `POST /api/answer`: as today, with `orchestratorId` for a free message.
- `POST /api/item`: as today. The host takes the owner from the item.
- `POST /api/start-card`: confirm or reject a card by its hash.
- `POST /api/orchestrator/stop`: stops one co-orchestrator and its team leads.
- `POST /api/settings`: adds `maxOrchestrators` and the wake cap.
- `POST /api/cost-target`: sets or clears the cost target of one goal.
- `GET /api/board`, `GET /api/board/thread/<id>`: the board of each orchestrator.
  Today they read one family.

## Data models

### Orchestrator record

One for each, in the document `priority.orchestrators`.

| Field | Meaning |
|---|---|
| `orchestratorId`, `name` | The conversation, and the name that the engineer types |
| `goal`, `grant` | The goal, and the repo and secret names of the card or rule |
| `boardId` | Its board family |
| `costTargetUsd` | Optional |
| `nextCheck`, `followedUpAt` | The working list |
| `closedAs` | `done`, `stopped by engineer`, `failed`, or none |

### Records that gain `orchestratorId`

Team lead record, attention item, held post, wake outbox entry, start record of a
team lead, and the payload of a `board-post` action.

### Route

`TeamLeadRoute` gains `stop(childId)`, which ends the running turn of a team lead.

### Telegram

Delivery reads the messages of every orchestrator conversation, not one.

### Start card

`version`, `cardId`, `name`, `goal`, `repo`, `secrets`, `teamLeadModel`,
`costTargetUsd`. The hash covers all of them. A second confirm starts nothing.

### Inbox entry

| Field | Meaning |
|---|---|
| `list` | `decide`, `read`, `working`, `reminder`, or `handled` |
| `source` | The orchestrator, and the team lead when one exists |
| `kind` | An item kind, `start-card`, `job-done`, `day-report`, `cost-target`, or `stuck` |
| `level`, `due`, `remindAt`, `snoozedUntil` | Order and time |
| `record` | The record that the entry comes from |

A decision is never in `read`. An entry holds no option that a model wrote.

### Rules file, version 1

`<store>.rules.json`, written only by the engineer.

```json
{
  "version": 1,
  "rules": [
    {"id": "start-docs", "action": "start", "verdict": "ALLOW",
     "repo": "<owner>/<name>", "secrets": [],
     "teamLeadModel": "<provider>/<model>", "perDay": 2},
    {"id": "stop", "action": "stop", "verdict": "ASK"},
    {"id": "no-nudges", "action": "follow-up", "verdict": "DENY"}
  ]
}
```

A verdict is `ALLOW`, `ASK`, or `DENY`. The first `DENY` wins, then `ASK`. A start
or a stop with no matching rule gives `ASK`. A follow-up with no matching rule is
sent. A rule can hold `costTargetUsd`, and it is not required.

### Engineer question

Board epic E8 plans the tool `raise_blocker {to?, problem, tried, need}`. This
design adds the value `engineer` for `to`. The host then opens an item and marks
the lead as waiting, as `waiting_lead` does today. While it waits, the gate asks
for every unpressed send to that lead, and a reply of a model does not wake it.
Host code sends the answer of the engineer to the lead, as typed.

### CoBuilder kit

A Pi package: `package.json` with a `pi` key, `skills/`, `agents/`, `extensions/`,
`scripts/`, and `shared/`. A manifest names the plugin, the version, and the
commit of each file.
