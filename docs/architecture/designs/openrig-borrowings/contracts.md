# Contracts: openrig-borrowings

These are predictions. They start from the end state of board E8 and E9 of
`priority-dev-board`. Of this design, only part of the grant rule has code.

## Endpoints

- `GET /api/day/<date>`: one day report as JSON. It needs the page token. The
  host builds it from records and calls no model.
- `GET /api/conversation/<id>` (extended): a team lead view also returns the
  team lead's own session entries, read from its session file and redacted.
- `GET /api/state` (extended): each team lead adds its derived state with its age,
  one line, context use, cost, and `checkResult`.
- `GET /api/state` (extended): also returns `settings`: each value of the config
  file, or of its fallback, with its source, the cause when the file is refused,
  and the hash of the file.
- `POST /api/settings`: saves the config file. It needs the page token and the
  hash that the page read. A file that changed since then gets 409 and nothing is
  written. A model name that is not listed by Pi on the team lead machine is
  refused with the cause, and nothing is saved.

## Messages in an ensemble (E0, ADR-0065)

- `steer_team_lead`: `{ childId, text }`. `childId` takes the name or the id of a
  team lead of the ensemble. It needs no reading. It starts a stopped lead.
- Each steer has a `steerId` from its tool call. The same text in a new call is a new
  steer. A rerun of one call sends nothing twice.
- One lead thread for each team lead. It holds each steer, each report, and the last
  response of each stop. Only the host sets the role of an author.
- A steer of the own orchestrator is an instruction. A post of another team lead is
  coordination. No message grants a secret or a repo.
- A stop gives one input, `stop:<sessionId>:<leafId>`, with the last response. The
  reading has the state `reading`, `read`, or `not read` with a cause.
- No count or length of our own stops a message. Messages that wait for a busy agent
  join into its next turn.
- `DigestState`: `leaf_id`, `digest`, and `gaps`, one file for each session.

## Data models

### Team lead record

The record `priority.team_lead_records` of ADR-0056 holds `childId`, `task`,
`sessionFile`, `secrets`, `writable`, `startedAt`, and `name` today. This design
adds the fields below. A restart of the host starts no Pi.

| New field | Meaning |
|---|---|
| `grantRule`, `noRestart` | The record was saved under the grant rule, or it never starts again |
| `model`, `subAgentModel` | The models that the host chose at the start. The host never reads them from the session file |
| `goal`, `check`, `baseCommit`, `checkResult` | The done check (E8) |
| `silentReported` | The silent stop that already has an item (E8) |

The newest stop stays in `priority.waiting_leads`. A sent steer stays in its
authorization record. A work folder comes from the jobs root and `childId`. No
second copy of these sits in the record. Code derives the state at read time:
`working`, `stopped` since a time, `done`, `lost link`, or `unknown`.

### Coding harness adapter

Board slice 34 gives the adapter and the session reader. Only
`coding_harness/pi/` holds a Pi fact. This design adds these members:

| Member | Use |
|---|---|
| `modelOf`, `modelListArgs`, `modelListed` | The chosen model and its check (E3) |
| `session.resumeStateOf` | Missed work after a restart (E3) |
| `session.entries` | The own session view (E7) |
| `statsLine`, the signal `stats` | Context use and cost (E7) |

It removes `session.workFolder`, which reads a folder from a file that the team
lead writes (E2).

### Job folders

| Path | Holds |
|---|---|
| `<jobsRoot>/<childId>/work` | The work folder, also `HOME` |
| `<jobsRoot>/<childId>/session` | The session file and the agent folder |
| `<jobsRoot>/<childId>/tmp` | The temporary files (new) |

Every host with team leads runs with `--sandbox`, which requires `--jobs-root`. The
path is on a disk. The sandbox of a team lead binds `tmp` at `/tmp`, in place of a
memory folder. The inspector and the repo git sandboxes keep the memory folder.
The launch gives each team lead the environment entry
`PRIORITY_TEAM_LEAD=<childId>`, and the host stops a team lead by that entry. The
host warns when `--store` or `--jobs-root` is under `/tmp`. A studio stop removes
each `node_modules` folder, also in a work folder.

### Lost steer

A restore does not retire the authorization record of a lost steer. It adds
`lostAt` to the record and keeps it, so the day report still lists the steer. The
steer tool then accepts a new send of the same action. A team lead can edit its
session file, and a studio stop can cut it. So a steer can look lost when it was
not. A new send still passes the steer gate.

### Telegram press on a grant item

`/allow <code>` in a typed message of an allowed sender presses one grant item. The
code is `<number>-<first 8 characters of the action hash>`. A forwarded or bot
message presses nothing. No other item kind has a Telegram press.

### Page socket

Board slice 38 serves the web page on a Unix socket that no sandbox mounts. This
design changes no route of the API and no page token.

### Studio stop

A studio stop ends each team lead process. It opens no item for a team lead that
ends by itself, and no silent stop item. It can lose the writes of the last
seconds. So a closed item can be open again, a press can be needed again, and a
Telegram message can go twice. Telegram keeps a message to the bot for 24 hours at
most. An open grant or question item holds the studio awake for up to 8 hours.

### Attention item

| Field | Meaning |
|---|---|
| `kind` | `gate`, `question`, `process-exit`, `board-post` (a held post of ADR-0056), or `grant` (a held start). Each gets a closed record |
| `childId`, `level`, `number`, `time` | As today. A held post and a grant item have no `childId` |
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
The host runs one daily timer, which never counts as work for the sleep rule.
`board-steer` and `board-post` sends appear under "sent without you".

### Done check

The engineer sets it with a `Check: <command>` line in a goal input. A host
without `--sandbox` refuses it. It runs with no secrets and no model keys, which
needs a new launch mode. A check needs a repo job, and a start with a check and no
repo fails and says why. It runs on a clean copy of the commit of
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

The file is JSON, as here, or YAML. One YAML parser reads both. The loader refuses
an unknown field. It refuses a `secret:` or `repo:` word
anywhere in `goal`, and a goal line that starts with `Check:`, because the host
acts on them. The host adds the `repo:` line from
the card to the task, because the route reads the repo from the task. The host reads `Check:` only from a
message that the engineer typed. The file never carries policy, decider
rules, orchestrator instructions, key variable names, values, paths, sandbox
binds, or commands. The confirmation card lists each secret, and for a repo job
the GitHub token.

### Config file, version 1

One YAML file for every host and environment (ADR-0060). `--config <file>` names
it, and the default is `priority.yaml` in the folder of the store.

```yaml
version: 1
repos:
  - <owner>/<name>
models:
  orchestrator: <provider>/<model>
  team_lead: <provider>/<model>
  sub_agent: <provider>/<model>
limits:
  max_orchestrators: <number>
```

Each part but `version` is optional. The schema is closed, and an unknown field
refuses the file and names it. `chief-orchestrator` slice 19 adds `limits`. The
file holds no secret, no secret name, no path, and no machine name.

A value in the file wins over a flag or a variable. A value that the file does not
set falls back to the order of today: the command line flag, the variable, the
`.env` file, then the default. The orchestrator model applies at the next host
start. The team lead and sub agent models apply to new team leads. A restored
team lead keeps its saved model, and the Pi adapter drops the model flags of the
extra arguments. The model of a team file wins over the config file for the job
that it starts.

`repos` limits the repos that a task may name, when it is not empty. A message of
the engineer still names the repo. A listed repo never grants.

A save keeps the comments of the file and adds one line to
`<store>.config-changes.jsonl`: the time, the author, and the fields that changed.
The engineer shares the file as a copy or through a git repository. The host
refuses a path inside the jobs folder or the repos folder. The deploy script never
replaces the file of a host unless the engineer passes one.

A model name must be in a model list, with the exact id. Pi accepts an unknown id
with a warning only, so `get_state` is not enough. For team leads and sub agents,
the list is `pi --list-models` on the team lead machine, run with the keys of
`--model-key-env`. For the orchestrator, the host accepts `nvidia`, `openrouter`,
or `ollama`, and falls back when the value is wrong.

The Pi adapter returns one agent file for each built-in sub agent type, and the
launch writes it at each start. A sub agent model that nothing sets writes none.
The sub agent model is a default only. An agent file in the work folder, under
`.pi/agents/` or `.agents/agents/`, wins over it.
