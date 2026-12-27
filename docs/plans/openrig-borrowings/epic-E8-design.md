# Epic Technical Solution Design: E8, lead isolation

Feature: openrig-borrowings
Epic ID: openrig-borrowings/E8

## Scope and Intent

One team lead cannot reach what belongs to another team lead or to the host. A
security check found three faults. Each was confirmed by reading the code, and no
exploit ran.

| Fault | Where |
|---|---|
| Each repo job gets the shared mirror read-write. A hook or a setting there runs in a later job, which holds its secrets | `rpc_team_lead_route.ts`, `withWritable`. `repo_git.ts`. `team_lead_launch.sh` |
| `inspect_workspace` binds the `cwd` of a session header that the team lead writes | `workspace_inspection.ts`, `teamLeadFolder` |
| A record saved before the grant rule keeps names that only a model wrote | `team_lead_records.ts`, then `restart` |

The session file link fault belongs to E1.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `repo_workspace/repo_mirror.ts`, `repo_git.ts` and tests | Host-only mirror path. One clone for each job | 3 |
| `secret_sharing/team_lead_launch.ts`, `team_lead_launch.sh` | `gitArgv` gains read-only binds | 3 |
| `stop_delivery/rpc_team_lead_route.ts` | No mirror in a team lead sandbox | 3, 5 |
| `priority-dev/scenarios/peer-thread.json` | The check reads `.git/config`, because `.git` is now a folder | 3 |
| `workspace_inspection/` | The folder comes from the route | 4 |
| `coding_harness/` (board slice 34) | Remove `session.workFolder` | 4 |
| `engineer_channels/web_page_host.ts` | Team leads need `--sandbox` | 4 |
| `stop_delivery/team_lead_route.ts`, `team_lead_registry/team_lead_records.ts` | Grant mark, `noRestart` | 5 |
| `team_lead_oversight/oversight_host.ts` | Mark at save, one host input for each reset record | 5 |
| `DDD-VOCABULARY.md` | `Job clone` replaces `Job worktree`. `Repo mirror` changes | 3 |

## Types & Signatures

```ts
// repo_workspace/repo_mirror.ts
export function mirrorPath(reposRoot: string, repo: RepoRef): string; // <reposRoot>/.host/<owner>/<name>.git
export function cloneJob(git: GitRun, o: { mirror: string; workDir: string; branch: string;
  defaultBranch: string; url: string }): Promise<void>; // replaces addWorktree

// repo_workspace/repo_git.ts
repoGitArgv(o: { launch; sessionFile; reposRoot; mirror; args; use: "mirror" | "job" }): string[];

// secret_sharing/team_lead_launch.ts
gitArgv(o: { vaultDir; names; readOnly: string[]; writable: string[]; workDir; args }): string[];

// stop_delivery/team_lead_route.ts
workFolder?(childId: string): string | undefined;
// TeamLeadRecord gains grantRule?: 1 and noRestart?: string.

// team_lead_registry/team_lead_records.ts
export type GrantReset = { childId: string; secrets: string[]; repoJob: boolean };
export function adoptTeamLeads(harness, route, remember): Promise<GrantReset[]>;
```

**Clone.** A `mirror` command writes the mirror and may hold the token. A `job`
command reads the mirror, writes the job work folder, and holds no token. The
steps are:

1. `git clone --no-hardlinks <mirror> <workDir>`. A hard link would let the team
   lead change an object of the mirror.
2. `git fetch <mirror> +refs/remotes/origin/*:refs/remotes/origin/*`. The clone
   alone holds only the old branch heads of the mirror.
3. `git remote set-url origin <the GitHub URL>`.
4. `git checkout -b pl/<childId> origin/<default branch>`.

**Old mirrors.** The new path differs, so the host never runs git in a mirror that
a team lead could write. The old folders stay on disk, unused.

**Inspector.** The route knows the work folder from the jobs root and the team
lead id. No file of the team lead names it.

**Old records.** A record with no `grantRule` loads with no secret. A record with a
`writable` folder is an old repo job, and it gets `noRestart`. The host saves the
changed record. It admits one input with the request id `grant-reset:<childId>`
that names what it dropped. `restart` throws the `noRestart` text.

## Slice Decomposition

1. **Slice 3**: the clone. It needs board slices 33 and 34.
2. **Slice 4**: the inspector folder and the sandbox requirement. It needs board
   slice 34.
3. **Slice 5**: old records. It needs slices 1 and 3, and board slice 36, so that
   a press restart is proved too.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 3 | `repo_workspace/repo_clone_isolation.test.ts` | Real git and real `bwrap`. A hook and a `core.hooksPath` of job A do not run in job B. No lead argv holds the mirror. A push goes to the GitHub URL |
| 4 | `workspace_inspection/workspace_inspection_tool.test.ts`, `web_page_host_sandbox.test.ts` | A rewritten header changes no bind. A start with no sandbox fails with the reason |
| 5 | `team_lead_registry/old_records.test.ts` | A seeded old record starts with no name. A press restart does the same. One message, also after a second restart |

Existing tests that pin the worktree and the writable mirror change. One live run on
the studio does a repo job with a push. It also tries question 9 of
`01-product.md`.

## Risks & Open Questions

- A team lead with the token can push to a branch that a later job checks out. The
  token reaches every repo that it allows. This epic does not close that.
- Each job holds a full copy of its repo, and a large repo starts slower.
- An extension that a team lead writes in its agent folder, or a repo keeps in its
  work folder, may read the model keys before the board extension. Not tested.
- The sandbox requirement also needs a vault and a jobs root.
- A record saved between slice 1 and slice 5 has no mark, so it loses its names.
