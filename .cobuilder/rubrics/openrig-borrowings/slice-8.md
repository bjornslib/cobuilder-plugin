# Rubric: Slice 8 — Each repo job has its own clone

Feature: openrig-borrowings
Epic: openrig-borrowings/E2
Slice goal: A git hook or setting that one team lead writes never runs for another. No team lead can open the mirror. A repo job still pushes its branch.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

All paths start at `priority-dev/hosts/durable/`. The isolation tests need Linux and `bwrap`. A skipped test is not evidence.

## Criteria

### C1 — A hook or setting of job A never runs for job B [CRITICAL]
**Must be true:** Job A writes a `post-checkout` hook, a `core.hooksPath`, and a git setting that runs a program. None runs in job B, or in a git command of the host.
**Evidence to check:**
- `cd priority-dev && npm test --workspace=priority-dev-durable-host -- repo_clone_isolation`
- The test uses real git and real `bwrap`. Each planted program writes a marker file.
- After job B starts and pushes, no marker exists, and no secret of job B is in job A.
**Scoring:**
- 1.0 — all three attacks fail, proven with real programs
- 0.5 — only the hook attack is tried
- 0.0 — one marker appears

### C2 — No team lead can open the mirror [CRITICAL]
**Must be true:** No team lead launch binds the mirror. A team lead cannot read, list, or write it. No object file of a job clone is a hard link to the mirror. The host runs no git command in an old mirror folder.
**Evidence to check:**
- The test reads each team lead argv, and tries the three acts from inside the sandbox.
- The test compares the inode numbers of the objects.
- The test seeds a hostile hook in the old mirror path, and starts a job.
**Scoring:**
- 1.0 — each part holds with real programs
- 0.5 — proven from the argv only
- 0.0 — the mirror is reachable, or a hard link exists

### C3 — The clone commands hold no token [CRITICAL]
**Must be true:** A git command that writes the job work folder has no GitHub token in its environment. A command that writes the mirror does not write a work folder.
**Evidence to check:**
- Run the `repo_git` and clone tests. Read the environment that each git command received.
- Put a marker token in the vault. It is in no file of the job clone.
**Scoring:**
- 1.0 — holds for each command, tested
- 0.5 — holds, but no test reads the environment
- 0.0 — the token reaches a job command or the clone

### C4 — A repo job works as before
**Must be true:** The job is on `pl/<childId>` from the default branch. Each branch of the remote shows as `origin/<branch>`. `origin` is the GitHub URL, and a push reaches it. Two jobs on one repo both work.
**Evidence to check:**
- Run the clone and `repo_mirror_two_jobs` tests with a local git remote.
**Scoring:**
- 1.0 — each part holds
- 0.5 — a branch is missing, or two jobs are not tried
- 0.0 — the push fails or goes to the mirror

### C5 — The peer thread scenario reads the new layout
**Must be true:** The repo check of `priority-dev/scenarios/peer-thread.json` passes for a clone, where `.git` is a folder.
**Evidence to check:**
- Read the check. Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- scenario_files scenario_checks`.
**Scoring:**
- 1.0 — the check passes on a real clone
- 0.5 — the file changed with no run of the check
- 0.0 — the check fails

### C6 — The live run shows it
**Must be true:** On the studio, a real team lead does a repo job and pushes. The record states if a team lead can read the model keys after a restart. It tries a file in its agent folder and in its work folder.
**Evidence to check:**
- Read `docs/plans/openrig-borrowings/live/slice-8-record.md`: the command, the output, and the times.
- `grep -nE 'sk-[A-Za-z0-9_-]{16,}|nvapi-|gh[pousr]_[A-Za-z0-9]{16,}|github_pat_|[0-9]{8,}:[A-Za-z0-9_-]{30,}|token=[0-9a-f]{16,}' docs/plans/openrig-borrowings/live/slice-8-record.md` prints nothing.
- The record holds no key, token, or secret value.
**Scoring:**
- 1.0 — real output shows the push and the answer on the model keys
- 0.5 — one of the two has no output
- 0.0 — no record, a run with a stand-in model, or a secret value in the record

## Regression check

- All tests that passed before this slice still pass. A test that pinned the worktree or the writable mirror now pins the clone.
- Files outside this scope stay unchanged, apart from tests and test support: `repo_workspace/`, `secret_sharing/team_lead_launch.ts`, `stop_delivery/rpc_team_lead_route.ts`, `priority-dev/scenarios/peer-thread.json`.

## Out of scope — do not penalise

- The inspector folder (slice 9), the safe read (slice 10), and old repo records (slice 11)
- Removal of old mirror folders or old job folders
- A push to a branch that a later job checks out (accepted risk)
- A fix for model keys that a team lead can read. The record only reports it
