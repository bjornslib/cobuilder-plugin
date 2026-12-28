# How a team lead is restored and resumed

The epic and slice numbers in this note, and in diagrams 11 and 12, are those of the removed plan, not those of `04-slices.md`.

This note explains Gates 2 and 3 for epic E1. Nothing in it is built yet. The
diagrams are in `diagrams/`.

## The idea

Nothing is copied or snapshotted. The job folders stay where they are. The host
saves a short record that says how to start each team lead again. Pi then reads
its own session file.

## Where the files are today

This section corrects an earlier version of this note. It said that the job
folders stay, which holds only when the host has `--jobs-root` on a disk folder.

- With no `--jobs-root`, the web host puts session files in
  `/tmp/priority-dev-route-choice` and work folders in
  `/tmp/priority-dev-remote-coding`. Both paths are constants of two probes.
- A host restart leaves them. A reboot or a cleanup of `/tmp` can remove them.
- With `--sandbox`, the host requires `--jobs-root`. The sandbox then mounts
  `/tmp` as a memory folder, so that each team lead sees only its own temporary
  files.
- In the sandbox, long command output, sub agent transcripts, and sub agent
  worktrees go to that memory folder. Each restart of a Pi loses them.

The design now keeps both on disk. The host requires `--jobs-root`, and the
sandbox binds a job folder at `/tmp`. Each team lead still sees only its own
files. Nothing removes old job folders yet. This is not built, and no slice holds
it yet.

## What stays and what is lost

| Part | After a restart |
|---|---|
| Session file | Stays. Pi resumes it with `--session` |
| Work folder (git worktree on `pl/<childId>`, also `HOME`) | Stays, with uncommitted files |
| Agent folder (`PI_CODING_AGENT_DIR`) | Stays. The launch copies the template only when the folder is absent |
| Sub agent sessions | Stay, per the README of the sub agent package. Not tested |
| Secrets and model keys | Read again from the vault and `.env` at each start |
| Sandbox `/tmp` | Lost today. The design moves it to the job folder |
| Running commands, dev servers, background jobs | Lost |
| A steer that Pi had only queued | Lost. The restore reports it |
| A half written answer | Lost |

## The steps

1. The host opens its store and reads `priority.team_leads`.
2. It stops each process on the team lead machine that carries the mark of a
   saved team lead.
3. It adopts each team lead. No Pi starts.
4. It reads each session file. A finished run that the store never saw is
   admitted once. A run that was cut off gives one notice. A sent steer that the
   file does not hold gives one notice, and it can be sent again. The host keeps
   its record and marks it lost.
5. The page shows each team lead with `lost link`.
6. The first steer stops marked processes again, then starts
   `pi --mode rpc --session <file>` with the saved provider and model.
7. The host asks Pi for its state. A wrong model sends nothing.
8. The host sends the steer.

The host records the provider and model when it starts a team lead. It does not
read them from the session file, because a team lead can write that file. Pi
accepts an unknown model id with only a warning, so the host also checks the id in
the model list. A draft review found this after Gate 3, and the approved plan
still needs the change. `00-status.md` lists all five changes.

A resumed Pi makes no model request until it gets a prompt. An early start would
gain nothing and would hold your secrets in an idle process.

## How a cut off run resumes

The session file keeps the tool call that was running. On the first request,
`pi-ai` adds the result "No result provided" for that call. The model then
decides what to do. It may run the command again, so a command that is not safe
to repeat is a risk.

## Test results

The scripts in `restart-tests/` ran on 2026-12-26 with Pi 1.11.0 and a local
stub model. No real model ran.

| # | Test | Result |
|---|---|---|
| 1 | Kill Pi during a tool call | The file holds the request and the tool call. It holds no result |
| 2 | Steer during that run, then kill | Pi answered `queued`. The file does not hold the text |
| 3 | Kill with no sandbox | The shell command kept running and wrote its file |
| 4 | Resume the file | Same model. 0 model requests in 5 s. The first prompt sends "No result provided" |
| 5 | Kill while text streams | The file does not hold the partial answer |
| 6 | Kill inside `bwrap` | The shell command ended. It did not finish |
| 7 | `SIGTERM` or a closed input | Pi exits at once. The file ends with an `aborted` message |
| 8 | Resume after the provider was removed | With no `--model`, Pi changes provider with only a warning. With `--provider` and `--model`, Pi exits with an error |
| 9 | Look for Pi in the process list | The line reads `pi`. A search for the session file finds nothing |
| 10 | Stop by an environment mark | It found Pi, the shell, and the command, and stopped all three |

A separate check ran the stop by mark inside `bwrap` as a user that is not root.
It found and stopped the marked processes.

## What the tests changed in the plan

1. The stop uses an environment mark, not `pkill` on the command line.
2. The restore reports a lost steer.
3. A host stop closes each Pi cleanly first.
4. A restore passes the saved provider and model.

## Not tested

- The Pi version on the team lead machine. It may differ from 1.11.0.
- A link drop through pi-env.
- A real model that reads "No result provided".
- Sub agents and compaction after a restore.

Slice 5 checks the first three on the real machine. It should also start one sub
agent before the restart.
