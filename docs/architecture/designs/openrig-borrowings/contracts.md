# Contracts: openrig-borrowings

These are predictions. No code exists yet.

## Endpoints

- `GET /api/day/<date>`: one day report as JSON. It needs the page token. The
  host builds it from records and calls no model.
- `GET /api/conversation/<id>` (extended): a team lead view also returns the
  team lead's own session entries, read from its session file and redacted.
- `GET /api/state` (extended): each team lead adds its derived state with its age,
  one line, context use, cost, and `checkResult`.

## Data models

### Team lead state

One entry for each team lead. It holds what a restore needs. The report of 24
December 2026 calls it the job record. A restore reads it, starts no Pi, and
starts Pi at the first steer.

| Field | Meaning |
|---|---|
| `childId` | The team lead |
| `task`, `goal` | The task of the orchestrator, and the engineer's own goal text |
| `sessionFile`, `workDir` | Where the session and the work sit |
| `secrets`, `repo` | The names and the repo that the engineer named |
| `newestReading` | Hash, time, status, and message id of the last stop |
| `mirror`, `model` | The repo mirror, and the provider and model of the last stop |
| `check` | The done check command, if the engineer gave one |
| `checkResult` | `passed`, `failed`, or none, with the time and the output head |
| `closedAs` | `met`, `stopped by engineer`, `failed`, or none while open |

The state is derived at read time: `working`, `stopped` since a time, `done`,
`lost link` (a record with no live process), or `unknown`.

### Attention item

| Field | Meaning |
|---|---|
| `kind` | `gate`, `question`, `process-exit`, or `board-post` |
| `childId`, `level`, `number`, `time` | As today |
| `verdict`, `ruleId`, `actionHash`, `readingHash` | Set only for `gate` |
| `choices` | Optional, with at most one recommended |

### Closed item record

On close, the host writes a record keyed by the item number. Then it retires the
open item, as it does today. The record holds the item, the closing reason, the
time, and the answer text. The closing reason is one of `allowed`, `denied`,
`answered`, `withdrawn`, `overtaken`, or `team lead ended`. Code sets it from
facts.

### Day report

A report covers the time from the end of the last report to now. It holds its
sections, a list of the sources that it could not read, and a delivery record.
The host runs one daily timer. Once the board exists, `board-steer` and
`board-post` sends appear under "sent without you".

### Done check

The engineer sets it with a `Check: <command>` line in a goal input. A host
without `--sandbox` refuses it. It runs with no secrets and no model keys, which
needs a new launch mode. For a repo job it runs on a clean copy of the commit of
the team lead, with test and script files from the base branch. The page flags a
change to those files.

### Team file, version 1

```json
{
  "version": 1,
  "name": "fix-one-test",
  "description": "One team lead fixes one failing test.",
  "goal": "Fix the failing test in the repo and show the test output.",
  "repo": "example-owner/example-repo",
  "secrets": ["TEST_API_TOKEN"],
  "teamLead": { "provider": "openrouter", "model": "<model-id>" }
}
```

The loader refuses an unknown field. It refuses `secret:` and `repo:` inside
`goal`, because the host acts on them. The file never carries policy, decider
rules, orchestrator instructions, key variable names, values, paths, sandbox
binds, or commands. The confirmation card lists each secret, and for a repo job
the GitHub token.
