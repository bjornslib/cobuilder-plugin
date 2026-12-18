# Live run record: a job starts from a repo (slice 27)

## Setup

- Date: 2026-12-19 (studio clock 2026-12-18 UTC). Branch `design/priority-dev-pi-extension`, slice base `b44c8141`.
- Host: `~/.local/bin/priority-orchestrator` on this Mac, with `--sandbox --repos-root ~/priority-dev-vision/repos --vault-dir ~/priority-dev-vision/secrets`, team leads on the Lightning studio.
- Vault: the file `secrets/GITHUB_PERSONAL_ACCESS_TOKEN` (mode 600), copied from the studio `.env`. The value is in no file of this record.
- Scratch repo: none exists yet, and the token cannot create one (HTTP 403). This run uses the small public repo `bjornslib/mcp-to-uber-skills-converter` and only reads it. Pushes are slices 28 and 29.

## Run

The goal (posted to `/api/answer`) asked for one team lead with the task `repo:bjornslib/mcp-to-uber-skills-converter Run git status, git branch, and git log in your work folder and write the outputs to proof.txt`.

- The host made the mirror `~/priority-dev-vision/repos/bjornslib/mcp-to-uber-skills-converter.git` and a worktree in `jobs/team-lead-0e7b9569-…/work` on branch `pl/team-lead-0e7b9569-c5f3-4780-8e44-38bdb05d63de`.
- `proof.txt` in the work folder (written by the team lead inside the sandbox):

```
=== git status ===
On branch pl/team-lead-0e7b9569-c5f3-4780-8e44-38bdb05d63de
Your branch is up to date with 'origin/main'.
Untracked files: proof.txt
=== git branch ===
+ main
* pl/team-lead-0e7b9569-c5f3-4780-8e44-38bdb05d63de
=== git log --oneline -3 ===
e4d7321 feat: Initial release of MCP Skills Plugin v1.0.0
```

- The mirror `config` holds the plain URL `https://github.com/bjornslib/mcp-to-uber-skills-converter.git` and `fetch = +refs/heads/*:refs/remotes/origin/*`. The work folder's `.git` file points into the mirror.
- `grep -F` of the token value over the mirror, over all of `jobs/`, and over the host store (`store.sqlite`, `-shm`, `-wal`) found no match.

## Real bwrap test on the studio

`npx vitest run repo_workspace` on the studio (bubblewrap 0.9.0): 39 tests passed, 0 skipped, including the planted-hooks test: a credential helper, a `url.*.insteadOf` entry, and `reference-transaction` and `post-checkout` hooks that write a marker outside the binds never ran during a fetch and a worktree add through `repoGitArgv`.
