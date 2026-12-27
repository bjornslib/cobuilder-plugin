# Contracts: openrig-borrowings

These are predictions. They build on `design/priority-dev-board`. No code of this
design exists yet.

## Endpoints

- `GET /api/day/<date>`: one day report as JSON. It needs the page token. The
  host builds it from records and calls no model.
- `GET /api/conversation/<id>` (extended): a team lead view also returns the
  team lead's own session entries, read from its session file and redacted.
- `GET /api/state` (extended): each team lead adds its derived state with its age,
  one line, context use, cost, and `checkResult`.
- `GET /api/state` (extended): also returns `settings`, the current web settings.
- `POST /api/settings`: saves the web settings. It needs the page token. A model
  name that is not listed by Pi on the team lead machine is refused with the
  cause, and nothing is saved.

## Data models

### Team lead state

The record `priority.team_lead_records` of ADR-0056 holds the id, task, session
file, secret names, writable folders, start time, and name. It gains the fields
below that it lacks. A restart starts no Pi. `restart_team_lead`, an answer, or a
steer starts a stopped lead.

| Field | Meaning |
|---|---|
| `childId` | The team lead |
| `task` | The task of the orchestrator |
| `sessionFile`, `workDir` | Where the session and the work sit |
| `secrets`, `mirror` | The granted names, and the repo mirror of a repo job |
| `model` | The provider and model that the host chose at the start. The host records it before the first prompt, and never reads it from the session file |
| `startedAt`, `lastStopAt` | Times |
| `newest` | Session id, leaf id, message id, and Reading of the last stop |
| `sentSteers` | The action hash and text of each steer since the last stop |

E5 adds `goal` (the engineer's own goal text), `check`, and `checkResult`. E2
adds `closedAs`. The state is derived at read time: `working`, `stopped` since a
time, `done`, `lost link` (a record with no live process), or `unknown`.

### Job folders

| Path | Holds |
|---|---|
| `<jobsRoot>/<childId>/work` | The work folder, also `HOME` |
| `<jobsRoot>/<childId>/session` | The session file and the agent folder |
| `<jobsRoot>/<childId>/tmp` | The temporary files (proposed) |

The host requires `--jobs-root` when it starts team leads. The path is on a disk.
The sandbox of a team lead binds `tmp` at `/tmp`, in place of a memory folder.
The inspector and the repo git sandboxes keep the memory folder. With no sandbox,
the route sets `TMPDIR` to it. The route starts each team lead with the
environment entry `PRIORITY_TEAM_LEAD=<childId>`, and stops a team lead by that
entry. The host warns when `--store` or `--jobs-root` is under `/tmp`.

### Lost steer

A restore does not retire the authorization record of a lost steer. It adds
`lostAt` to the record and keeps it, so the day report still lists the steer. The
steer tool then accepts a new send of the same action. A team lead can edit its
session file, so a steer can look lost when it was not. A new send still passes
the steer gate.

### Attention item

| Field | Meaning |
|---|---|
| `kind` | `gate`, `question`, `process-exit`, or `board-post`, a held post of ADR-0056. A held post gets a closed record too |
| `childId`, `level`, `number`, `time` | As today |
| `verdict`, `ruleId`, `actionHash`, `readingHash` | Set only for `gate` |
| `choices` | Later. Not in the planned epics, because a model writes a choice and your answer would carry it |

### Closed item record

On close, the host writes a record keyed by the item number. Then it retires the
open item, as it does today. The record holds the item, the closing reason, the
time, and the answer text. The closing reason is one of `allowed`, `denied`,
`answered`, `withdrawn`, `overtaken`, or `team lead ended`. Code sets it from
facts.

### Day report

A report covers the time from the end of the last report to now. It holds its
sections, a list of the sources that it could not read, and a delivery record.
The host runs one daily timer. The board of ADR-0056 exists, so `board-steer` and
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

The loader refuses an unknown field. It refuses `secret:`, `repo:`, and `Check:`
inside `goal`, because the host acts on them. The host reads `Check:` only from a
message that the engineer typed. The file never carries policy, decider
rules, orchestrator instructions, key variable names, values, paths, sandbox
binds, or commands. The confirmation card lists each secret, and for a repo job
the GitHub token.

### Web settings, version 1

The file `<store>.settings.json`, beside the policy file.

```json
{
  "version": 1,
  "models": {
    "orchestrator": "<provider>/<model>",
    "teamLead": "<provider>/<model>",
    "subAgent": "<provider>/<model>"
  },
  "repos": ["<owner>/<name>"]
}
```

A missing model falls back to the command line flag, then to the default. A model
in the file wins over the flag. The orchestrator model applies at the next host
start. The team lead and sub agent models apply to new team leads. A restored team
lead keeps its saved model, and the host removes model flags from the extra Pi
arguments. The model of a team file wins over the file for the job that it starts.

`repos` limits the repos that a task may name, when it is not empty. A message of
the engineer still names the repo. Whether a listed repo counts as named is an
open question (ADR-0059).

A model name must be in a model list, with the exact id. Pi accepts an unknown id
with a warning only, so `get_state` is not enough. For team leads and sub agents,
the list is `pi --list-models` on the team lead machine, run with the keys of
`--model-key-env`. For the orchestrator, the host accepts `nvidia`, `openrouter`,
or `ollama`, and falls back to the flag when the file is wrong. Each save adds one line to
`<settings file>.changes.jsonl`: the time, the author, and the fields that changed.

The sub agent model needs `--sandbox`. The launch script writes agent files after
it copies the agent template, one for each built-in sub agent type. A file without
`subAgent` writes none. The sub agent model is a default only. An agent file in
the work folder, under `.pi/agents/` or `.agents/agents/`, wins over it.

