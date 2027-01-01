# Epic Technical Solution Design: S4 - Saved and synced work

Feature: ensemble-shapes
Epic ID: ensemble-shapes/S4

## Scope and Intent

The host saves uncommitted work at every stop and before any take-down without changing the lead's checked-out branch or staging index.
The host pushes committed work to the team lead's own branch (`pl/<childId>`) after scanning for known secrets, opening an attention item on any secret match, and never pushing to `main` or the default branch.
The host notifies a team lead in one line when its branch falls behind sibling or target commits, leaving merge and conflict resolution to the team lead.
The orchestrator chooses the workspace mode for each lead: own copy (default), shared with one writer, shared with several writers, or read-only at a fixed commit with no GitHub token.

## Files Touched

All paths start at `priority-dev/hosts/durable/`, unless they start with `priority-dev/` or `docs/`.

| Path | Change | Slice |
|---|---|---|
| `repo_workspace/git_sync.ts` | New: `saveWip`, `pushLeadBranch`, `behindNotice` | 11, 12, 13 |
| `repo_workspace/secret_scan.ts` | New: scan unpushed diff and blobs against vault values, `.env` values, and known token patterns | 12 |
| `stop_delivery/deliver_stop.ts`, `goal_delivery/take_down_tool.ts` | Trigger `saveWip` at each stop and before take-down; push clean commits; include behind notice on steer or stop follow-up | 11, 12, 13 |
| `attention_notification/attention_item.ts` | Open `secret-push-blocked` (or `gate`) attention item when secret scan blocks a push | 12 |
| `repo_workspace/repo_mirror.ts`, `stop_delivery/job_repo.ts` | Add `shared-one-writer`, `shared-multi-writer`, and read-only fixed-commit (`pinnedCommit`) workspace setup | 14 |
| `secret_sharing/team_lead_launch.ts`, `repo_workspace/repo_git.ts` | Omit `GITHUB_TOKEN` (and write push rights) when `access === "read"` | 14 |
| `priority-dev/agents/team_lead.md` | Instruct team leads on commits, self-merging on behind notices, and writer rules in shared folders | 12, 13, 14 |
| `docs/architecture/contexts/cobuilder-priority/boundary.yaml` | Record `git_sync.ts` and `secret_scan.ts` edges | 11 to 14 |

## Types & Signatures

```ts
// repo_workspace/git_sync.ts
export type WipSnapshot = { ref: string; treeHash: string; dirtyFiles: number };
export function saveWip(o: { git: GitRun; childId: string; seq: number }): Promise<WipSnapshot | null>;

export type PushOutcome =
  | { state: "pushed"; branch: string; commits: number }
  | { state: "nothing" }
  | { state: "blocked-secret"; findings: { file: string; kind: string }[] }
  | { state: "refused-main"; branch: string };
export function pushLeadBranch(o: {
  git: GitRun;
  childId: string;
  defaultBranch: string;
  scan: (diffText: string) => { file: string; kind: string }[];
}): Promise<PushOutcome>;

export function behindNotice(o: { branch: string; behindBy: number }): string; // e.g. "Behind <branch> by <N> commits."

// repo_workspace/secret_scan.ts
export function scanCommitDiff(diffText: string, knownSecrets: readonly string[]): { file: string; kind: string }[];
```

**Non-destructive WIP save (Slice 11).** `saveWip` copies `.git/index` to a temporary `GIT_INDEX_FILE`, stages tracked and untracked non-ignored files into that temporary index (`git add -A`), runs `git write-tree`, creates a detached commit via `git commit-tree` if the tree differs from `HEAD`, and stores it under `refs/priority/wip/<childId>/<seq>`.
The working tree, `HEAD`, current branch name, and real `.git/index` are untouched.

**Guarded push (Slice 12).** Before pushing, `pushLeadBranch` checks that the target ref is `pl/<childId>` and refuses any push targeting `main`, `master`, or `defaultBranch`.
It computes the diff of unpushed commits (`origin/<branch>..HEAD` or `defaultBranch..HEAD`) and runs `scanCommitDiff` against all learned vault secrets, `.env` secrets, and known token regexes (`sk-`, `nvapi-`, `ghp_`, `github_pat_`, `AKIA`).
Any match aborts the push without sending objects to GitHub and opens one attention item naming the file and secret kind (never the secret value).

**Behind notice (Slice 13).** After mirror fetch or sibling push, the host checks `git rev-list --count HEAD..<targetRef>` and delivers a single line naming the branch and commit count (`Behind <branch> by <N> commits.`).
The host never executes `git merge` or `git rebase` on behalf of a lead.

**Work folder modes (Slice 14).**
- `own`: dedicated worktree/clone on `pl/<childId>`.
- `shared-one-writer`: both leads bind the shared `workDir`; non-writer leads launch with `access: "read"` and no `GITHUB_TOKEN`.
- `shared-multi-writer`: leads bind the shared `workDir`; only the designated writer commits and receives push flow.
- `read` access (e.g., reviewer): host clones at `baseCommit` (or fixed commit) using host-side mirror with no `GITHUB_TOKEN` injected into the lead sandbox.

## Slice Decomposition

1. **Slice 11** implements detached WIP snapshotting at every stop and before take-down without touching branch or index.
2. **Slice 12** implements secret-scanned pushes to `pl/<childId>`, main-branch refusal, and attention items on secret hits.
3. **Slice 13** implements behind-branch detection and the one-line notice for team lead self-merging.
4. **Slice 14** implements workspace folder modes (`own`, `shared-one-writer`, `shared-multi-writer`) and read-only fixed-commit clones with no GitHub token.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 11 | `repo_workspace/git_sync_wip.test.ts` | Dirty tracked, staged, and untracked files saved to `refs/priority/wip/...`; `git branch --show-current` and `git diff --cached` unchanged |
| 12 | `repo_workspace/git_sync_push.test.ts`, `repo_workspace/secret_scan.test.ts` | Push to bare remote `pl/<childId>` succeeds; vault secret or token pattern aborts push and opens item; push to `main` refused |
| 13 | `repo_workspace/git_sync_behind.test.ts` | Sibling advance emits one-line behind notice with branch and count; lead merges without host merge |
| 14 | `repo_workspace/workspace_modes.test.ts`, `secret_sharing/team_lead_launch_git.test.ts` | Own, shared-one-writer, and shared-multi-writer binds; `access: "read"` gets fixed commit and zero `GITHUB_TOKEN` |

## Risks & Open Questions

- **Large untracked artifacts:** `git add -A` on temporary index can capture build caches unless `.gitignore` excludes them; enforce a size limit or respect `.gitignore`.
- **Concurrent index lock in `shared-multi-writer`:** Two writers editing files do not lock git, but if a second lead ignores prompt rules and runs `git add`, `.git/index.lock` can collide.
- **Secret scan coverage:** `scanCommitDiff` catches exact vault values and common prefixes, but base64-encoded or split secrets require careful review before merge.
