# Rubric: Slice 12 — The host pushes the commits of a team lead

Feature: ensemble-shapes
Epic: ensemble-shapes/S4
Slice goal: Its commits are on its own branch on GitHub. A commit that holds a known secret is not pushed, and you get an item. The host never pushes to the main branch.
Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`
Paths: under `priority-dev/hosts/durable`, unless they start with `priority-dev/` or `docs/`.

## Criteria

### C1 — Clean commits push only to the team lead's own branch [CRITICAL]
**Must be true:** Committed work on `pl/<childId>` is pushed to the remote branch `pl/<childId>`. If the lead checked out `main`, `master`, or the repository default branch, `pushLeadBranch` refuses to push to it (`refused-main`).
**Evidence to check:**
- Run `cd priority-dev && npm test --workspace=priority-dev-durable-host -- git_sync_push`.
- Verify against a real local bare remote that commits push to `refs/heads/pl/<childId>` while `main` stays at its original SHA, and that attempting to push `main` is refused.
**Scoring:**
- 1.0 — pushes succeed to `pl/<childId>` on a bare remote and `main`/default branch pushes are strictly refused
- 0.5 — `pl/<childId>` push works, but `main`-branch guard lacks an explicit negative test
- 0.0 — host can push to `main` or fails to push `pl/<childId>`

### C2 — Secret-bearing commits never leave the machine and open one attention item [CRITICAL]
**Must be true:** Before pushing, `scanCommitDiff` checks unpushed commits against all vault secrets, `.env` secrets, and known token regexes. Any match aborts the push (`blocked-secret`), leaves the remote branch without those commits, and opens one attention item naming the file and secret kind without leaking the secret value.
**Evidence to check:**
- Run `repo_workspace/secret_scan.test.ts` and `git_sync_push.test.ts`.
- Commit both a vault secret value and a `sk-...`/`ghp_...` pattern, verify the remote never receives the object, verify one attention item opens, and verify the item text contains zero secret characters.
**Scoring:**
- 1.0 — vault secrets and token patterns block push before network transfer, open one redacted item, and keep the remote clean
- 0.5 — blocks vault secrets, but `.env` or regex pattern or attention item redaction lacks coverage
- 0.0 — a commit containing a secret is pushed to the remote, or the attention item leaks the secret value

### C3 — Host never runs `git merge`
**Must be true:** No code in `repo_workspace/git_sync.ts` or host push paths executes `git merge` or `git rebase`.
**Evidence to check:**
- Inspect `repo_workspace/git_sync.ts` and grep for `merge` / `rebase` in host git wrappers.
**Scoring:**
- 1.0 — host never merges or rebases
- 0.0 — host executes `git merge` or `git rebase`

## Regression check

- Existing `secret_redaction*.test.ts` and `repo_git.test.ts` pass.
- `boundary.yaml` records `repo_workspace/secret_scan.ts`.

## Out of scope — do not penalise

- Saving uncommitted WIP (slice 11)
- Notifying a lead when behind (slice 13)
