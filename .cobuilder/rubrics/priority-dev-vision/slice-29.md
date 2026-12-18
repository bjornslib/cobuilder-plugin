# Rubric: Slice 29 — Two team leads, one repo

Feature: priority-dev-vision
Epic: priority-dev-vision/E12
Slice goal: Two jobs on the same repo each push their own branch and open their own pull request, and each sees the other's branch after a fetch
Test command: `cd priority-dev && npm test --workspace hosts/durable`

## Criteria

### C1 — Two jobs share one mirror [CRITICAL]
**Must be true:** Two jobs on the same repo use the same mirror and have two worktrees on two branches. A fetch in one shows the other's pushed branch. The work folders hold no file of the other job, and a start of the second job does not disturb the first job's worktree or its local commits.
**Evidence to check:**
- A test with real git on a local bare remote: two jobs, a push from each, a fetch, and a check of both worktrees.
**Scoring:**
- 1.0 — tested
- 0.5 — only the branches
- 0.0 — a shared work folder, or a lost commit

### C2 — Two pull requests live
**Must be true:** A live run with two jobs on the scratch repo opens two pull requests, one for each branch, and each job reports its link.
**Evidence to check:**
- The evidence file with both URLs.
**Scoring:**
- 1.0 — shown
- 0.0 — not shown

### C3 — No token in the record
**Must be true:** No token value appears in the evidence, a committed file, or the host log.
**Evidence to check:**
- `grep -c` of the value over those files.
**Scoring:**
- 1.0 — none
- 0.0 — one found

## Regression check

- All tests that passed before this slice must still pass.
- Files outside the slice scope must remain unchanged. Scope: priority-dev/hosts/durable/repo_workspace/ and the evidence file of this slice.

## Out of scope — do not penalise

- Anything that the slice description does not name.
