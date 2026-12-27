# Contracts: chief-orchestrator

These are predictions. No code exists.

## The child pipe

The chief starts a child process and holds its standard input and output. Each
message is one JSON object on one line. Only host code writes a message.

From the chief to a child:

| Type | Fields | Meaning |
|---|---|---|
| `start` | `messageId`, `goal`, `grant` | Start the goal. The goal is quoted data for the model. The grant is a record that host code writes |
| `press` | `messageId`, `itemNumber`, `decision` | The engineer pressed a button |
| `answer` | `messageId`, `itemNumber` or none, `text` | The engineer typed an answer |
| `follow_up` | `messageId` | Ask the child to report on its goal. The child writes the text |
| `stop` | `messageId` | Stop the team leads and exit |

From a child to the chief:

| Type | Fields | Meaning |
|---|---|---|
| `snapshot` | `items`, `working`, `reports`, `costUsd` | The newest state of the child |
| `outcome` | `messageId`, `result` | What one message did |

A child saves each `messageId` that it handled. A repeat gets the same outcome.

## Endpoints of the chief

Each needs the page token of the chief. A child has none.

- `GET /api/inbox`: the five lists.
- `POST /api/inbox/press`: a press or an answer on one item of one child.
- `POST /api/inbox/due`: sets or clears a due date, a snooze, or a reminder.
- `POST /api/start-card/confirm`: starts a child when the hash matches.
- `POST /api/child/stop`: stops one child.
- `GET /api/state`, `POST /api/answer`: as today, for the chief itself.

## Data models

### Child registry entry

One for each child, in the chief store.

| Field | Meaning |
|---|---|
| `orchestratorId`, `name` | The child, and the name that the engineer types |
| `cardId`, `goal`, `grant` | What the start card or rule granted |
| `store`, `jobsRoot`, `reposRoot` | Where it runs |
| `startedAt`, `restarts` | Its process |
| `nextCheck`, `followedUpAt` | The working list |
| `closedAs` | `done`, `stopped by engineer`, `failed`, or none |

### Start card

`version`, `cardId`, `goal`, `repo`, `secrets`, `teamLeadModel`, `costCapUsd`. The
hash covers all of them. The chief model fills the card. Only the confirm of the
engineer, or a rule, acts on it. The grant is `repo`, `secrets`, `teamLeadModel`,
and `costCapUsd`.

### Inbox entry

| Field | Meaning |
|---|---|
| `list` | `decide`, `read`, `working`, `reminder`, or `handled` |
| `source` | The child, and the team lead when one exists |
| `kind` | An item kind of the child, `start-card`, `job-done`, `day-report`, or `stuck` |
| `level`, `due`, `remindAt`, `snoozedUntil` | Order and time |
| `record` | The record that the entry comes from |

A decision is never in `read`. An entry holds no option that a model wrote.

### Rules file, version 1

`<store>.rules.json`, written only by the engineer.

```json
{
  "version": 1,
  "maxRunning": 3,
  "rules": [
    {"id": "start-docs", "action": "start", "verdict": "ALLOW",
     "repo": "<owner>/<name>",
     "teamLeadModel": "<provider>/<model>", "costCapUsd": 5, "perDay": 2},
    {"id": "stop", "action": "stop", "verdict": "ASK"},
    {"id": "no-nudges", "action": "follow-up", "verdict": "DENY"}
  ]
}
```

A start rule names no secret, so a child that needs one needs a card. A repo in a
rule gives the child the GitHub token, as for any repo job.

A verdict is `ALLOW`, `ASK`, or `DENY`. The first `DENY` wins, then `ASK`. A start
or a stop with no matching rule gives `ASK`. A follow-up with no matching rule is
sent. A file that does not load gives `ASK` for a start or a stop. A change writes
one line to a change log.

### Engineer question

A team lead calls the tool `ask_engineer {question}`. The host opens an attention
item. While the item is open, the steer gate denies every unpressed steer to that
team lead. Host code sends the answer of the engineer to the team lead, as typed.

### CoBuilder kit

A Pi package: `package.json` with a `pi` key, `skills/`, `agents/`, `extensions/`,
`scripts/`, and `shared/`. A manifest names the plugin, the version, and the
commit of each file.
