# Rubric: Slice 27 — A job starts from a repo

Feature: priority-dev-vision
Epic: priority-dev-vision/E12
Slice goal: A goal that names `repo:owner/name` starts a team lead in a git worktree on branch `pl/<childId>` of one shared bare mirror, with every host git command run inside the sandbox, and no token in the mirror
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — Shared bare mirror, tracked fetch [CRITICAL]
**Must be true:** The mirror is `<reposRoot>/<owner>/<name>.git`, made by `git clone --bare` of the plain https URL, with `remote.origin.fetch` set to `+refs/heads/*:refs/remotes/origin/*` (never `--mirror`). A later fetch leaves another job's local `pl/*` branch as it was. Each job gets a worktree on a new branch `pl/<childId>` from `origin/<default branch>` in its work folder. A goal with no repo starts as before.
**Evidence to check:**
- A test with real git on a local bare remote: two jobs; a fetch after the second start keeps the first job's unpushed `pl/*` commit. Fake-process tests pin the clone argv and the refspec.
**Scoring:**
- 1.0 — tested with real git, including the kept `pl/*` branch
- 0.5 — only argv tests
- 0.0 — `--mirror`, or a fetch that moves local branches

### C2 — The host runs git only inside the sandbox [CRITICAL]
**Must be true:** Every git command of the host in a mirror (clone, fetch, worktree add) goes through the sandbox argv with the binds of a team lead of that repo. A credential helper, a `url.*.insteadOf` entry, and `reference-transaction` and `post-checkout` hooks planted in the mirror never run outside the sandbox's binds.
**Evidence to check:**
- A test with real git and bwrap (skipped with a named reason where bwrap is absent, and run on the studio) plants each item and shows that none writes outside the binds. A test that every host git call uses the sandbox argv.
**Scoring:**
- 1.0 — both tests, and the studio run
- 0.5 — the argv test only
- 0.0 — the host runs git in the mirror outside the sandbox

### C3 — No token in the mirror, an argv, or a log [CRITICAL]
**Must be true:** The token reaches git only through a credential helper that reads the environment of that one command. The mirror's `config`, `packed-refs`, and every argv hold no token value.
**Evidence to check:**
- A test with a fake token over a local remote: grep the mirror, the recorded argv, and the log for the value.
**Scoring:**
- 1.0 — none found
- 0.0 — any found

### C4 — Live clone
**Must be true:** A live run on the studio starts a job whose goal names the scratch repo, and the job's work folder is a worktree on `pl/<childId>` of the shared mirror, which binds read-write in the sandbox.
**Evidence to check:**
- The evidence file: the commands and their output (no token value).
**Scoring:**
- 1.0 — shown
- 0.5 — shown on a local remote only
- 0.0 — not shown

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/repo_workspace/ (new), the launch in team_lead_sandbox/ and goal_delivery/, and the evidence file of this slice.

## Out of scope — do not penalise

- Anything that the slice description does not name.
