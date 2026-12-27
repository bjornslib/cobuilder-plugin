# Contracts: chief-orchestrator

These are predictions. No code exists.

## Endpoints

On the chief host, each needs the page token of the chief.

- `GET /api/inbox`: the five lists, built from the records of each child and of
  the chief.
- `POST /api/inbox/press`: a press or an answer. The chief relays it to the child
  that owns the item, and returns the outcome of the child.
- `POST /api/inbox/due`: sets or clears a due date, a snooze, or a reminder.
- `POST /api/start-card/confirm`: starts a child when the hash matches.
- `POST /api/child/stop`: stops one child.
- `GET /api/state`, `POST /api/answer`: as today, for the chief itself.

On a child host, new:

- `POST /api/chief`: model text of the chief. It needs the chief token. The child
  admits it with the intro `The chief orchestrator writes:` and the request id
  `chief:<id>`. It grants nothing.
- `POST /api/answer`, `POST /api/item`: the engineer path. Only the chief host
  code calls them for a relayed press or answer, with the page token of the child.

## Data models

### Child registry

One entry for each child, in the chief store.

| Field | Meaning |
|---|---|
| `orchestratorId` | The child |
| `goal`, `repo`, `secrets`, `teamLeadModel`, `costCap` | What the start card or rule granted |
| `port`, `store`, `jobsRoot`, `reposRoot` | Where it runs |
| `pid`, `startedAt`, `restarts` | Its process |
| `nextCheck`, `followedUpAt` | The working list |
| `closedAs` | `done`, `stopped by engineer`, `failed`, or none |

The tokens of a child are in a file of mode 600 outside the store. The redactor
learns them.

### Start card

`version`, `goal`, `repo`, `secrets`, `teamLeadModel`, `costCap`. The hash covers
all of them. The chief model fills it. Only the confirm of the engineer acts on it.

### Inbox entry

| Field | Meaning |
|---|---|
| `list` | `decide`, `read`, `working`, `reminder`, or `handled` |
| `source` | The child, and the team lead when one exists |
| `kind` | An item kind of the child, `start-card`, `job-done`, `day-report`, or `stuck` |
| `level`, `due`, `remindAt`, `snoozedUntil` | Order and time |
| `record` | A link to the record that the entry comes from |

A decision is never in `read`. An entry holds no option that a model wrote.

### Rules file, version 1

`<store>.rules.json`, written only by the engineer.

```json
{
  "version": 1,
  "maxChildren": 3,
  "rules": [
    {"id": "follow-up", "action": "follow-up", "verdict": "ALLOW"},
    {"id": "start-docs", "action": "start", "verdict": "ALLOW",
     "repo": "<owner>/<name>", "secrets": [], "costCap": 5},
    {"id": "stop", "action": "stop", "verdict": "ASK"}
  ]
}
```

A verdict is `ALLOW`, `ASK`, or `DENY`. The first `DENY` wins, then `ASK`. No
match gives `ASK`. A file that does not load gives `ASK` for every action. A
change writes one line to a change log.

### CoBuilder kit

A Pi package: `package.json` with a `pi` key, `skills/`, `agents/`, `extensions/`,
`scripts/`, and `shared/`. A manifest names the plugin, the version, and the
commit of each file.
