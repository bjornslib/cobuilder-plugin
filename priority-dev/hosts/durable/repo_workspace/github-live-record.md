# Live record: team leads push and open pull requests, two team leads on one repo (slices 28 and 29)

- Date: 2026-12-19. Host: `~/.local/bin/priority-orchestrator` on this Mac (`--sandbox --repos-root ~/priority-dev-vision/repos --vault-dir ~/priority-dev-vision/secrets`), team leads on the Lightning studio. Scratch repo: `bjornslib/priority-dev-scratch` (private). Token: the vault file `GITHUB_PERSONAL_ACCESS_TOKEN`, a fine-grained token that expires on 2027-01-17.
- No `secret:` line was in any goal. The host gave the token to each repo job by name.

## Slice 28: one team lead pushes and opens a pull request

The goal (posted to `/api/answer`) asked the orchestrator to start one team lead on `repo:bjornslib/priority-dev-scratch`: write `slice28.txt`, commit, `git push origin HEAD`, and `gh pr create --fill`. The team lead did all of it inside its sandbox, and the orchestrator gave the engineer the link:

```
https://github.com/bjornslib/priority-dev-scratch/pull/1   (branch pl/team-lead-c802ea8b-…, one file, one commit)
```

## Slice 29: two team leads, one repo

One goal started two team leads on the same repo. Each wrote its own file, pushed its own branch, and opened its own pull request at the same time:

```
#1 pl/team-lead-c802ea8b-923f-45d4-974f-99efa8d3ea80 files=slice28.txt commit=slice 28 live run
#2 pl/team-lead-e2be89ce-297c-4fdd-bb0b-57e4120afcba files=slice29-b.txt commit=slice 29 b
#3 pl/team-lead-f2a8845f-133d-4000-aa00-8fa2de789137 files=slice29-a.txt commit=slice 29 a
```

- `git worktree list` in the shared mirror `repos/bjornslib/priority-dev-scratch.git` shows the mirror and three worktrees (the three jobs), each on its own `pl/<id>` branch.
- `git branch -r` in the mirror shows `origin/main` and the three `origin/pl/*` branches, so each job sees the others' branches after a fetch.
- Each pull request holds only its own file and one commit.

## Secrets

`grep -F` of the token value over the mirror (`repos/`), over all of `jobs/`, and over the host store (`/tmp/pv27/store.sqlite`, `-shm`, `-wal`) found no match. The mirror `config` holds the plain URL `https://github.com/bjornslib/priority-dev-scratch.git` and the refspec `+refs/heads/*:refs/remotes/origin/*`.
