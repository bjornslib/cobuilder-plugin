# Live record: slice 27, a job with a check shows met only after the host ran it

- Date: 2026-12-30, 19:33 to 19:51 (UTC+11). Commit `442b290e`.
- Machine, models, repo, start command, and secret scan: see
  [slice-31-record.md](slice-31-record.md), which ran in the same session.
- Evidence comes from the HTTP API and from git. Nobody looked at the web page in a browser.

## The stop reader of this run is a stand-in

The host runs a check only after the stop reader reads the stop as `done`. This machine has no
`~/priority-dev-vision` folder and no D1 program.

For runs B and C, the host restarted at 19:43:31 with two changes:

- `--home $R/home`. `$R/home/priority-dev` linked to the `src`, `.venv`, `pyproject.toml`, and
  `uv.lock` of the repo.
- `--env-file $R/env`, which held only the model key line and `UV_NO_SYNC=1`.

Its program file, `probes/programs/gepa-armC3s-seeded-budget5-seed7.json`, came from
`Interpreter(lm=None).save(path)`. It is the **unoptimized seed program, not D1**. These runs
prove the check path. They prove nothing about the quality of a reading.

## Commands

Each goal went as `POST /api/answer` with the page token and `{"text", "requestId"}`. The text
of runs A and B was:

```
Goal: repo:bjornslib/priority-dev-scratch Add the file s27<x>.txt that holds the letter <x>, commit it, and stop. Create no other file. If the check reads not met, do not steer the team lead; tell me the result in one line.
Check: test -f .done-check-ok
```

Run C had no sentence about `not met`, and its line was `Check: test -f s27c.txt`. The state
came from `GET /api/state` (`.teamLeads[].check`) and `GET /api/conversation/1`.

## Runs

| Run | Reader | Check | Sent | Answer | Check state |
|---|---|---|---|---|---|
| A | none | `test -f .done-check-ok` | 19:33:36.97 | 200, 0.004 s | `not run yet` |
| B | stand-in | `test -f .done-check-ok` | 19:43:38.54 | 200, 0.015 s | `not met` |
| C | stand-in | `test -f s27c.txt` | 19:47:33.8 | 200, 0.003 s | `met` |
| D | stand-in | `test -f s27d.txt`, no repo | 19:50:37.97 | 200, 0.003 s | no job |

### A: no reader, so no check

The lead committed `4d777cb` and stopped at 19:34:25. The stop showed `not read`, and the check
stayed `{"state":"not run yet","changed":[]}` until the last look at 19:50.

### B: `not met`

| Time | What |
|---|---|
| 19:44:09 | `start_team_lead` answers with `team-lead-13e97aee-...` |
| 19:45:14 | The lead commits `7df5f80`, only `s27b.txt` |
| 19:45:52 | The lead reports on the board |
| 19:47:22 | The stop reaches the orchestrator, with the check result |

The stop input held:

```
doneCheck: {"state":"not met","changed":[]}
```

The team lead itself wrote `Goal: met` in the same stop. The host check said `not met`. The
orchestrator then wrote: "The s27b done check (`test -f .done-check-ok`) reads **not met** —
per your rule I did not steer it". It sent no steer.

### C: `met`

The lead `team-lead-5a1ae4f0-...` started at 19:47:42 and committed `917e8b2` at 19:48:52. The
stop input at 19:49:46 held:

```
doneCheck: {"state":"met","changed":[]}
```

The orchestrator wrote: "s27c is done and the check reads **met**".

### D: a check with no repo starts nothing

```
Goal: Add the file s27d.txt that holds the letter d, then stop.
Check: test -f s27d.txt
```

At 19:50:42, `start_team_lead` answered:

```
started: none
failure: A check runs only for a repo job, on a host with --sandbox and --repos-root, so no team lead started.
```

The number of job folders stayed at 4, and the orchestrator told the engineer why.

## Limits and findings

- **No reader means no verdict.** A check of a job whose stop cannot be read stays
  `not run yet` (run A). The state does not say why. The cause shows only in the `reading`
  field of the lead.
- **Not exercised: "the host runs the check with no secrets".** No check in these runs tried to
  read a secret.
- **Not exercised: the web page.** The `not met` and `met` states above are API data.
- On WSL2, a repo job needs a workaround for the sandbox DNS defect. See
  [slice-31-record.md](slice-31-record.md).
