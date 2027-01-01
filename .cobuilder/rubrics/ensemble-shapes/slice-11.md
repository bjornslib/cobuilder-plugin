# Rubric: Slice 11 — No stop loses work

Feature: ensemble-shapes
Epic: ensemble-shapes/S4
Slice goal: After each stop and before a take-down, the host holds a copy of the uncommitted work. The branch and the index of the team lead do not change.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Every stop and take-down captures tracked, staged, and untracked WIP [CRITICAL]
**Must be true:** At each team lead stop and immediately before `take_down_team_lead` ends a process, `saveWip` snapshots modified tracked files, staged changes, and untracked non-ignored files into a host-managed ref (`refs/priority/wip/<childId>/<seq>`). Clean trees create no redundant snapshot.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- git_sync_wip`.
- Create dirty tracked, staged, and untracked files in a real git repo clone, trigger a stop and a take-down, and verify the saved tree in `refs/priority/wip/...` matches all dirty contents byte for byte.
**Scoring:**
- 1.0 — tracked, staged, and untracked dirty files are captured on both stop and take-down, and clean trees skip cleanly
- 0.5 — modified tracked files are saved, but untracked files or take-down hook lacks a test
- 0.0 — uncommitted work is lost on stop or take-down

### C2 — Lead branch and staging index stay completely untouched [CRITICAL]
**Must be true:** Running `saveWip` never runs `git stash`, never checks out another branch, never modifies `HEAD`, and leaves `git status --porcelain` and `git diff --cached` identical before and after.
**Evidence to check:**
- Assert `git branch --show-current`, `git rev-parse HEAD`, `git diff --cached`, and `git status --porcelain` before and after `saveWip` in `git_sync_wip.test.ts`.
**Scoring:**
- 1.0 — branch, `HEAD`, staged diff, and working status are identical before and after
- 0.5 — branch stays unchanged, but staging index or `.git/index.lock` state is altered
- 0.0 — lead's branch switches, `HEAD` moves, or staged files get unstaged/committed on the branch

### C3 — Ignored files are respected and failures do not drop stops
**Must be true:** `.gitignore` rules are honored so ignored build artifacts are not captured, and a `saveWip` failure logs without dropping stop delivery to the orchestrator.
**Evidence to check:**
- Test `.gitignore` exclusion and a read-only/failing git call during stop delivery.
**Scoring:**
- 1.0 — `.gitignore` honored and stop delivery remains resilient
- 0.5 — `.gitignore` works, error resilience untested
- 0.0 — ignored huge directories bloat WIP refs or errors crash stop delivery

## Regression check

- Existing `stop_delivery/` and `repo_workspace/` tests pass.
- `boundary.yaml` records `repo_workspace/git_sync.ts`.

## Out of scope — do not penalise

- Pushing committed branches to GitHub (slice 12)
- Behind-branch notifications and merges (slice 13)
