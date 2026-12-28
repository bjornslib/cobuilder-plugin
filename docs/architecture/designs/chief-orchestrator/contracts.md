# Contracts: chief-orchestrator

These are predictions. No code of this design exists. It starts from the planned
end of board E8 and E9: the Board contracts (ADR-0056), the role prompts, the
studio host (ADR-0057), and the coding harness adapter (ADR-0058).

## Tools of an orchestrator

- `propose_orchestrator` (chief only): `{ name, goal, repo?, secrets?,
  orchestratorModel?, teamLeadModel? }`. It saves a start card and opens it for the
  engineer. It starts nothing.
- `orchestrator_directory`: the name, board id, goal line, and address of each
  orchestrator, and the address of each of its team leads.
- `board_post`: as today, with a new optional field `to`, the name of an
  orchestrator. With no `to`, the post goes to the own board.
- `board`: reads, as today. `board_id` reads the board of another orchestrator.
- `steer_team_lead`, `start_team_lead`: own team leads only.

Two more tools come later: `finish_goal` for a co-orchestrator, and
`stop_orchestrator` for the chief. `read_skill` is for every orchestrator.

## Prompts

| File in `priority-dev/agents/` | Who gets it | Tools that it names |
|---|---|---|
| `orchestrator.md` (board E8) | Every orchestrator | The board E8 tools, `orchestrator_directory`, `read_skill` |
| `chief_part.md` | The chief | `propose_orchestrator`, `stop_orchestrator` |
| `co_orchestrator_part.md` | Each co-orchestrator | `finish_goal` |
| `team_lead.md` (board E8) | Each team lead | `board`, `raise_blocker` |

The host builds each orchestrator prompt at every start. The prompt test of board
E8 runs once for each role. Lead names and orchestrator names are one set, with
`chief`, `root`, `orchestrator`, and `engineer` reserved.

## The host on the studio

| Event | Rule |
|---|---|
| Sleep rule of board E9 | `mustStayAwake` is unchanged. Its signs come from every orchestrator and team lead |
| Host start | Each open co-orchestrator is restored before a turn runs or an input is sent |
| Studio stop | Each team lead process ends. It counts as no exit, no silent stop, and no stuck goal |
| Lost last writes | A card, an item, or a mark can be open again. A Telegram message or a steer can go twice |

## Board rules

| Rule | Value |
|---|---|
| Family | One for each orchestrator, with that orchestrator as anchor and resident |
| Address of an orchestrator on another board | `/root/<name>`, from `grantParticipation` |
| Write on another board | Orchestrators only, with the host grant |
| Team lead bridge | Unchanged. No `board_id`, so a team lead reads and writes its own board |
| Gate kind of a post | `board-post`, with `to` in the payload |
| Gate kind of a wake of a team lead | `board-steer`, decided for its owner |
| Grants | The grant rule below. A post grants nothing |
| Wake routing | Each name resolves to a conversation in the commit of the post |
| Role of a post | The host sets it (ADR-0065). A post of the chief to a co-orchestrator is an instruction. Each other post across ensembles is coordination |
| Number of messages | No limit. Waiting messages join into the next turn |
| A named team lead that does not run | No steer. Its owner gets one input |
| Name of an orchestrator | Letters, digits, `_`, and `-` |

## Grant rule

The engineer decided it on 2026-12-27.

- A new team lead gets a secret or a repo with no press only when the message that
  started the turn names it. Each other case waits for a press.
- A confirmed start card, or a rule in the Rules file, is the starting message of
  a new co-orchestrator.
- A forwarded or bot message is never the input of the engineer.
- Accepted gap: a misled orchestrator can reply to a lead that holds a secret,
  while the answer switch is on.
- Accepted gap: text that arrives during a turn can misuse a name that the
  starting message gives.

## The shared config file

`openrig-borrowings` adds it. The host takes it with `--config <file>`, and the
default is `priority.yaml` beside the store. This program uses these values.

```yaml
version: 1
repos: [owner/name]
models: {orchestrator: provider/model, team_lead: provider/model, sub_agent: provider/model}
limits: {max_orchestrators: 8}   # optional. With no value there is no limit
```

Each part but `version` is optional. A value in the file wins over a flag or a
variable. The start card of a co-orchestrator sets its repo and both of its
models, and the file gives their defaults.

## Endpoints

Each needs the page token.

- `GET /api/state`: adds `orchestrators`, each with its team leads, state, next
  check, and cost.
- `GET /api/inbox`: the five lists, for all orchestrators.
- `POST /api/inbox/due`: sets or clears a due date, a snooze, or a reminder.
- `POST /api/answer`: as today, with `orchestratorId` for a free message. An item
  answer goes to the owner of the item. The answer to an Engineer question goes to
  the team lead as typed, and its owner gets one note.
- `POST /api/item`: as today. The host takes the owner from the item.
- `POST /api/start-card`: confirm or reject a card by its hash, with an optional
  cost target.
- `POST /api/orchestrator/stop`: stops one co-orchestrator and its team leads.
- `POST /api/settings`: also saves `limits` to the config file.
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
| `orchestratorModel`, `teamLeadModel` | The models of this orchestrator and its team leads |
| `boardId` | Its board family |
| `costTargetUsd` | Optional |
| `nextCheck`, `followedUpAt` | The working list |
| `closedAs` | `done`, `stopped by engineer`, `failed`, or none |

### Records that gain `orchestratorId`

- Team lead record and start record of a team lead.
- Attention item, held start, held post, and held steer.
- Wake outbox entry and the payload of a `board-post` action.

The start key of a team lead also holds the owner.

### Route

`TeamLeadRoute` gains `stop(childId)`, which ends the marked processes of a team
lead and keeps its session. A stop of a co-orchestrator also sets `noRestart` on
its team lead records (`openrig-borrowings`).

### Telegram

Delivery reads the messages of every orchestrator conversation, not one. A start
card carries the code `<number>-<first 8 characters of the card hash>`. A typed
`/confirm <code>` of an allowed sender confirms it, in the form of `/allow`. A known
sender gets the reason for a forwarded, bot, or old code. An unknown sender gets no
reply. Each message to the engineer starts with `[<name>]`, also `[chief]`.

### Start card

`version`, `cardId`, `number`, `name`, `goal`, `repo`, `secrets`,
`orchestratorModel`, `teamLeadModel`. The hash covers all of them. A second
confirm starts nothing. With a repo, the card also lists
`GITHUB_PERSONAL_ACCESS_TOKEN`, which code derives and does not store.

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
     "orchestratorModel": "<provider>/<model>",
     "teamLeadModel": "<provider>/<model>", "perDay": 2},
    {"id": "stop", "action": "stop", "verdict": "ASK"},
    {"id": "no-nudges", "action": "follow-up", "verdict": "DENY"}
  ]
}
```

A verdict is `ALLOW`, `ASK`, or `DENY`. The first `DENY` wins, then `ASK`. A start
or a stop with no matching rule gives `ASK`. A follow-up with no matching rule is
sent. A rule can hold `costTargetUsd`, and it is not required. A `DENY` start rule
refuses the proposal with the reason, and no card shows. `ASK` shows a card.

### Engineer question

Board E8 gives the tool `raise_blocker {to?, problem, tried, need}`. This design
adds the value `engineer` for `to`. The host then writes no board thread. It opens
an item and marks the lead as waiting, as `waiting_lead` does today. While it waits, the gate asks
for every unpressed send to that lead, and a reply of a model does not wake it.
Host code sends the answer of the engineer to the lead, as typed.

### CoBuilder kit

A Pi package: `package.json` with a `pi` key, `skills/`, `agents/`, `extensions/`,
`scripts/`, and `shared/`. A manifest names the plugin, the version, and the
commit of each file. The studio deploy script puts it in the Pi agent template and
installs it there by a relative path.
