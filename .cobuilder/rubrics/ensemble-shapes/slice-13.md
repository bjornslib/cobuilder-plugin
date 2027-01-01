# Rubric: Slice 13 — A team lead knows when it is behind

Feature: ensemble-shapes
Epic: ensemble-shapes/S4
Slice goal: It gets one line that names the branch and the number of commits, and it merges them itself.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Host sends one line naming the branch and commit count when behind [CRITICAL]
**Must be true:** When target or sibling commits exist that are not in the lead's `HEAD`, the host delivers one single line naming the branch and the exact commit count (for example `"Behind origin/main by 3 commits."`). When up to date (`0` commits behind), nothing is sent.
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- git_sync_behind`.
- Advance the remote/mirror branch by `N` commits, trigger sync check, and assert the delivered message is one line containing both branch name and `N`.
**Scoring:**
- 1.0 — one-line notice names exact branch and commit count when behind, silent when up to date
- 0.5 — notice triggers, but spans multiple lines or omits branch/count
- 0.0 — lead receives no behind notice, or receives repeated notices for zero new commits

### C2 — The team lead merges itself and the host never merges [CRITICAL]
**Must be true:** The host never merges branches in code. `priority-dev/agents/team_lead.md` instructs the lead to fetch and merge the named branch and resolve conflicts itself when notified.
**Evidence to check:**
- Inspect `priority-dev/agents/team_lead.md` and `repo_workspace/git_sync.ts`.
- Verify a test (scripted or real git clone) where the lead runs `git fetch` and `git merge` upon receiving the notice, while the host executes zero merges.
**Scoring:**
- 1.0 — prompt rule documented, lead-side merge tested, zero host merges
- 0.5 — prompt rule documented, end-to-end merge check uses mock only
- 0.0 — host merges automatically, or lead prompt omits merge guidance

## Regression check

- All existing `repo_workspace/` and `team_lead_prompt.test.ts` tests pass.

## Out of scope — do not penalise

- Automated conflict resolution UI
- Cross-ensemble merge coordination (slice 21)
