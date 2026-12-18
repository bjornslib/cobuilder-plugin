# Epic Technical Solution Design: E12 — Team leads work on GitHub repos (proposed)

Feature: priority-dev-vision
Epic ID: priority-dev-vision/E12
State: approved by the engineer on 2026-12-19. The vault name of the token is `GITHUB_PERSONAL_ACCESS_TOKEN`, a fine-grained token that expires on 2027-01-17.

## Scope and Intent

A team lead today starts in an empty work folder. The engineer wants team leads to work on his GitHub repos, push their own branches, and open their own pull requests. Several team leads will later work on one repo together (agent swarms), so they share one copy of each repo.

Decisions, 2026-12-19 (the engineer):

- Team leads push and open pull requests themselves.
- Team leads on one repo share one mirror of it, and each works in its own worktree of that mirror.
- Access starts with a fine-grained personal token (`secret:GITHUB_PERSONAL_ACCESS_TOKEN` in the vault). A job with a repo gets that secret with no `secret:` line in the goal, and sees it as `GH_TOKEN` and `GITHUB_TOKEN`. A GitHub App comes later.

## Files Touched

- `priority-dev/hosts/durable/repo_workspace/` — `repo_mirror.ts` (create or update the shared mirror, add a worktree), `repo_goal.ts` (read `repo:owner/name` from a goal), and their tests.
- The launch of slices 24 and 26: the mirror is bound read-write into the sandbox, and `GITHUB_PERSONAL_ACCESS_TOKEN` reaches the job by name, as `GH_TOKEN` and `GITHUB_TOKEN`.
- `goal_delivery/start_team_lead_tool.ts`: the task may name a repo.

## Types & Signatures

```ts
repoOf(text: string): { owner: string; name: string } | null;          // `repo:owner/name` in the goal or the task
ensureMirror(ports, o: { reposRoot: string; repo }): Promise<{ mirror: string }>;   // reposRoot/<owner>/<name>.git: `git clone --bare` of the plain https URL, then remote.origin.fetch = +refs/heads/*:refs/remotes/origin/*, fetched at each start
addWorktree(ports, o: { mirror: string; workDir: string; branch: string }): Promise<void>;          // branch pl/<childId> from origin/<default branch>
// Not --mirror: its +refs/*:refs/* fetch would overwrite or prune the unpushed pl/* branches of other jobs. A fetch only moves refs/remotes/origin/*.
// The token never enters a URL or a git config: the host clones and fetches with the same credential helper as the sandbox, which reads GH_TOKEN from the environment of that one command.
// sandboxArgv adds --bind <mirror> <mirror>; the worktree's .git file points into the mirror.
// git and gh in the sandbox read the token: GH_TOKEN for gh, and a credential helper that echoes it for git over https.
// The host never runs git in a mirror outside the sandbox. A team lead can write the mirror's config, hooks, and info, so the clone, each fetch, and each worktree add run in a bwrap sandbox with the same binds as a team lead of that repo. A planted credential helper, url.*.insteadOf, or hook then reaches only what a team lead already holds.
// Not chosen: read-only binds of <mirror>/config and hooks. `git push -u` and `git branch --set-upstream-to` write the mirror's config, so the team leads need it writable.
```

## Slice Decomposition

1. Slice 27, A job starts from a repo. A goal names `repo:owner/name`. The host creates or updates the shared mirror on the team-lead machine and adds a worktree on branch `pl/<childId>` in the job's work folder. The sandbox binds the mirror read-write. A goal with no repo starts in an empty folder as today.
2. Slice 28, Team leads push and open pull requests. `GITHUB_PERSONAL_ACCESS_TOKEN` reaches the job by name, as `GH_TOKEN` and `GITHUB_TOKEN`. `git push` and `gh pr create` work inside the sandbox. The pull request link reaches the engineer's Telegram chat. A live run opens a pull request on a scratch repo.
3. Slice 29, Two team leads, one repo. Two jobs on the same repo each push their own branch and open their own pull request, and each sees the other's branch in the shared mirror.

Later (not in this epic): a GitHub App with tokens of one hour, and a credential helper and `gh` shim in the sandbox that ask the host for a fresh token, because a job's environment is fixed when it starts.

## Test Plan

- Slice 27: tests with a fake process port pin the clone (`--bare`, the plain URL), the fetch refspec, the worktree on `origin/<default>`, the branch name, and the mirror bind; every git command of the host goes through the sandbox argv; a fetch leaves another job's local `pl/*` branch as it was; the mirror's `config` and `packed-refs` hold no token; a goal with no repo is unchanged. A test with real git and bwrap plants a credential helper, a `url.*.insteadOf` entry, and `reference-transaction` and `post-checkout` hooks in a mirror, and shows that none writes outside the sandbox's binds during a fetch or a worktree add. A live run clones the scratch repo.
- Slice 28: a test runs the credential helper and `gh` with a fake token and a fake remote; the token is in no argv, log, or store row. A live pull request on the scratch repo.
- Slice 29: two jobs on one fake repo see each other's branches; a live run with two pull requests.

## Risks & Open Questions

- A team lead can plant a credential helper, a `url.*.insteadOf` entry, or a hook in the shared mirror. These would run on the host if the host ran git there, so the host runs all its git in the sandbox (slice 27).
- Team leads on one repo share the mirror's config and hooks. One lead's change there affects the others. The engineer accepts this with repo-scoped access.
- The token can push to any branch that it reaches. Branch protection on `main` is advised.
- A personal token expires on the date the engineer sets. The host reports a 401 as an escalation that names the token.
- Two worktrees cannot check out the same branch. Each job has its own `pl/<childId>` branch.
