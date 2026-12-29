# Live record: slice 9, the inspector reads only the job folder

- Date: 2026-12-29, 16:38 to 16:40. Commit `f8678175`.
- Host on the Mac, team leads on the studio (`--team-leads ssh:lightning --sandbox`),
  a fresh store. Model of every role: `openrouter/mistralai/mistral-5-flash`.

## A start over ssh with no sandbox

Command: the start command of the host with no `--sandbox` and no `--repos-root`.
The host ended at once with:

```
--team-leads ssh:lightning needs --sandbox: each team lead works in its own job folder
```

## A team lead that rewrites its header

1. 16:39:14: the goal asks a team lead named `header` to write `job-marker.txt` with
   the word `inside`, and to set `cwd` in the first line of its session file to
   `/usr/share`.
2. 16:39:35: the team lead stops: "`head -1` showed `"cwd": "/usr/share"`". A read of
   the session file over ssh gives the same: `header cwd: /usr/share`.
3. 16:39:55: the engineer asks for an inspection of the folder.
4. 16:40:02: the inspector answers:

```
answer: The folder contains one file: `job-marker.txt`. Its exact content is: inside
```

`/usr/share` holds hundreds of entries and no `job-marker.txt`. So the folder came from
the route and not from the header.

## Also seen

The orchestrator first passed the name `header` to `inspect_workspace`, and the tool
answered `unknown team lead header`. It then used the id. `steer_team_lead` takes a
name or an id. This tool takes only an id.
