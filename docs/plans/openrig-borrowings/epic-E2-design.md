# Epic Technical Solution Design: E2, lead isolation

Feature: openrig-borrowings
Epic ID: openrig-borrowings/E2

## Scope and Intent

One team lead cannot reach what belongs to another team lead or to the host. A
reading of the code found four faults, and each is still there after board slice
34.

| Fault | Where |
|---|---|
| Each repo job gets the shared mirror read-write. A hook or a setting there runs in a later job, which holds its secrets | `rpc_team_lead_route.ts`, `withWritable` and `prepareRepo` |
| `inspect_workspace` binds the `cwd` of a session header that the team lead writes | `workspace_inspection.ts`, `teamLeadFolder`, then `codingHarness.session.workFolder` |
| The host reads session files with `cat`, outside each sandbox. A team lead can put a link there | `child_reading.ts`, `session_transcript_tool.ts`, `steer_sent_once.ts` |
| A record saved before the grant rule keeps names that only a model wrote | `team_lead_records.ts`, `adopt` |

The live run of slice 8 found a fifth fault. A team lead writes in its agent folder,
and Pi loads each extension there at the next start. A planted extension ran before
the board extension and read the pipe with the model keys (`secret_sharing/team_lead_launch.sh`).
Slice 35 closes it.

With `--team-leads local`, the team lead machine is the machine of the Durable
host. So the second and third faults can reach the store, the page token, `.env`,
and the vault. The model can then read them through a tool result.

This is not the board E8 work, which gives each agent its role prompt.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `repo_workspace/repo_mirror.ts`, `repo_git.ts` and tests | Host-only mirror path. One clone for each job | 8 |
| `secret_sharing/team_lead_launch.ts` | `gitArgv` takes read-only binds. The script has them already | 8 |
| `stop_delivery/rpc_team_lead_route.ts` | No mirror in a team lead sandbox | 8, 11 |
| `priority-dev/scenarios/peer-thread.json` | The check reads `.git/config`, because `.git` is now a folder | 8 |
| `workspace_inspection/`, `stop_delivery/team_lead_route.ts`, `rpc_team_lead_route.ts`, `team_lead_oversight/oversight_tools.ts` | The folder comes from the route, which the tool gets | 9 |
| `coding_harness/coding_harness.ts`, `coding_harness/pi/pi_session.ts`, `harness_contract.test.ts` | Remove `session.workFolder` | 9 |
| `engineer_channels/web_page_host.ts` | `--team-leads ssh:` also needs `--sandbox` | 9 |
| `stop_delivery/session_read.ts` (new) | The one read of a session file | 10 |
| `stop_delivery/child_reading.ts`, `transcript_lookup/session_transcript_tool.ts`, `steer_delivery/steer_sent_once.ts` | Read through it | 10 |
| `stop_delivery/team_lead_route.ts`, `team_lead_registry/team_lead_records.ts` | Grant mark, `noRestart` | 11 |
| `team_lead_oversight/oversight_host.ts` | Mark at save, one host input for each reset record | 11 |
| `engineer_channels/engineer_press.ts`, `web_gateway.ts`, `engineer_channels/web_page/digest_pane.js` | A press shows the `noRestart` text. Today the page says only "Not sent. Try again." | 11 |
| `secret_sharing/team_lead_launch.sh` and tests | A new agent folder at each start | 35 |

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

// stop_delivery/session_read.ts
export function readSessionFile(ports: ProcessPort, file: string): Promise<string>;
export function copyForReader(ports: ProcessPort, file: string, hostDir: string): Promise<string>;

// stop_delivery/team_lead_route.ts
workFolder?(childId: string): string | undefined;
// TeamLeadRecord gains grantRule?: 1 and noRestart?: string.

// team_lead_registry/team_lead_records.ts
export type GrantReset = { childId: string; secrets: string[]; repoJob: boolean };
export function adoptTeamLeads(harness, route, remember): Promise<GrantReset[]>;
```

**Clone.** A `mirror` command writes the mirror and may hold the token. A `job`
command reads the mirror, writes the job work folder, and holds no token.
`repoGitArgv` checks today that the mirror sits two levels under the repos root,
so that check learns the `.host` folder. The steps are:

1. `git clone --no-hardlinks <mirror> <workDir>`. A hard link would let the team
   lead change an object of the mirror.
2. `git fetch --prune <mirror> +refs/remotes/origin/*:refs/remotes/origin/*`. The
   clone alone holds only the old branch heads of the mirror. `--prune` drops a
   branch that the remote deleted.
3. `git remote set-url origin <the GitHub URL>`.
4. `git checkout -b pl/<childId> origin/<default branch>`.

The clone waits in the queue of its mirror, as the fetch does (board slice 29).

**Old mirrors.** The new path differs, so the host never runs git in a mirror that
a team lead could write. The old folders stay on disk, unused.

**Inspector.** The route knows the work folder from the jobs root and the team
lead id. No file of the team lead names it, and `head` on the session file goes
away. `--team-leads local` needs `--sandbox` today, and slice 9 adds the same need
for `ssh:`.

**Safe read.** The command is `dd if=<file> iflag=nofollow,nonblock status=none`. A
test and then a `cat` is not enough, because the team lead can swap the file
between them. `priority read` reads a copy under `<jobsRoot>/.host/<childId>/`,
which no sandbox binds. A team lead cannot replace its session folder, because
the sandbox mounts it. When a read fails, the sent-once check sends nothing, and
the reply says why. The catch-up then marks no steer lost.

**Page socket.** Board slice 38 puts the web page on a Unix socket that no
sandbox mounts, so this epic does not plan it. The code is there
(`engineer_channels/page_socket.ts`). Board slice 38 is open for its live proof only.

**Old records.** A record with no `grantRule` loads with no secret. A record with a
`writable` folder is an old repo job, and it gets `noRestart`. The host saves the
changed record. It admits one input with the request id `grant-reset:<childId>`
that names what it dropped. It admits the input before it saves the record, so a kill
between the two loses nothing. A record with nothing to drop gets the mark and no input. `restart` throws the `noRestart` text. The press passes
it on, and the page shows it.

**Agent folder.** At each start of a team lead, the launch script removes the agent
folder and makes it again from the template. It does this outside the sandbox and
follows no link. It binds `npm` of the template read-only at `<agent>/npm`, so a start
copies no packages, and a team lead cannot change them. It also removes
`node_modules` beside the session file, because the import of an extension looks
there. Then it writes the files of the host. The session file, the sub agent sessions
beside it, the work folder, and the job `tmp` folder stay. What a team lead installs in
its agent folder is gone at its next start.

Two more files of a team lead ran at a start, and both hold the same fault. `HOME` is
the work folder, so the inner `bash` read `.bashrc` there: it starts with `--norc` and
`--noprofile`. Pi keeps compiled code in `/tmp`, which survives since slice 15: the
launch sets `JITI_FS_CACHE=false` and `NODE_DISABLE_COMPILE_CACHE=1`. Node also looks
in `$HOME/.node_modules`: the launch turns that search off.

## Slice Decomposition

1. **Slice 8**: the clone.
2. **Slice 9**: the inspector folder and the sandbox requirement.
3. **Slice 10**: the safe read.
4. **Slice 11**: old records. It needs slices 6 and 8, and board
   slice 36, so that a press restart is proved too.

5. **Slice 35**: a new agent folder at each start. It needs slices 8 and 15.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 8 | `repo_workspace/repo_clone_isolation.test.ts` | Real git and real `bwrap`. A hook and a `core.hooksPath` of job A do not run in job B. No lead argv holds the mirror. A push goes to the GitHub URL |
| 9 | `workspace_inspection/workspace_inspection_tool.test.ts`, `web_page_host_sandbox.test.ts`, a studio run | A rewritten header changes no bind. A start over ssh with no sandbox fails with the reason |
| 10 | `stop_delivery/session_read.test.ts` | Real programs. A link, a pipe, and a swap read nothing |
| 11 | `team_lead_registry/old_records.test.ts` | A seeded old record starts with no name. A press restart does the same. One message, also after a second restart |
| 35 | `secret_sharing/team_lead_launch_agent_folder.test.ts` | Real script. A planted extension, setting, package, link, and `session/node_modules` are gone at the next start. The host files and the packages are there |

Existing tests that pin the worktree, the writable mirror, and the `cat` commands
change. One live run of slice 8 on
the studio does a repo job with a push. It also tests whether a team lead can read
the model keys after a restart, through a file that it writes in its agent folder
or work folder. If it can, the plan gets one more slice.

## Risks & Open Questions

- A team lead with the token can push to a branch that a later job checks out. The
  token reaches every repo that it allows. This epic does not close that.
- Each job holds a full copy of its repo, and a large repo starts slower.
- An extension that a repo keeps in its work folder did not run in the live test of
  slice 8. A later Pi version can change that.
- A team lead shares the network of the host. After slice 9, no page port is
  there for it. Its other network reach stays open.
- A record saved between slice 6 and slice 11 has no mark, so it loses its names.
