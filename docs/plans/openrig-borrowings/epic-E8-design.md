# Epic Technical Solution Design: E8, lead isolation

Feature: openrig-borrowings
Epic ID: openrig-borrowings/E8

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

With `--team-leads local`, the team lead machine is the machine of the Durable
host. So the second and third faults can reach the store, the page token, `.env`,
and the vault. The model can then read them through a tool result.

This is not the board E8 work, which gives each agent its role prompt.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `repo_workspace/repo_mirror.ts`, `repo_git.ts` and tests | Host-only mirror path. One clone for each job | 3 |
| `secret_sharing/team_lead_launch.ts` | `gitArgv` takes read-only binds. The script has them already | 3 |
| `stop_delivery/rpc_team_lead_route.ts` | No mirror in a team lead sandbox | 3, 6 |
| `priority-dev/scenarios/peer-thread.json` | The check reads `.git/config`, because `.git` is now a folder | 3 |
| `workspace_inspection/`, `stop_delivery/team_lead_route.ts`, `rpc_team_lead_route.ts` | The folder comes from the route | 4 |
| `coding_harness/coding_harness.ts`, `coding_harness/pi/pi_session.ts`, `harness_contract.test.ts` | Remove `session.workFolder` | 4 |
| `engineer_channels/web_page_host.ts` | `--team-leads ssh:` also needs `--sandbox`. With `local`, the page listens on a Unix socket | 4 |
| `engineer_channels/web_gateway.ts` | Listen on a socket path | 4 |
| `priority-dev/tools/machines/lightning_studio/host.sh`, and the open script of board slice 38 | No page port. The tunnel forwards to the socket | 4 |
| `stop_delivery/session_read.ts` (new) | The one read of a session file | 5 |
| `stop_delivery/child_reading.ts`, `transcript_lookup/session_transcript_tool.ts`, `steer_delivery/steer_sent_once.ts` | Read through it | 5 |
| `stop_delivery/team_lead_route.ts`, `team_lead_registry/team_lead_records.ts` | Grant mark, `noRestart` | 6 |
| `team_lead_oversight/oversight_host.ts` | Mark at save, one host input for each reset record | 6 |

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

// engineer_channels/web_gateway.ts, ServeWebPageOptions
socketPath?: string; // listens here instead of port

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
2. `git fetch <mirror> +refs/remotes/origin/*:refs/remotes/origin/*`. The clone
   alone holds only the old branch heads of the mirror.
3. `git remote set-url origin <the GitHub URL>`.
4. `git checkout -b pl/<childId> origin/<default branch>`.

**Old mirrors.** The new path differs, so the host never runs git in a mirror that
a team lead could write. The old folders stay on disk, unused.

**Inspector.** The route knows the work folder from the jobs root and the team
lead id. No file of the team lead names it, and `head` on the session file goes
away. `--team-leads local` needs `--sandbox` today, and slice 4 adds the same need
for `ssh:`.

**Safe read.** The command is `dd if=<file> iflag=nofollow,nonblock status=none`. A
test and then a `cat` is not enough, because the team lead can swap the file
between them. `priority read` reads a copy under `<jobsRoot>/.host/<childId>/`,
which no sandbox binds. A team lead cannot replace its session folder, because
the sandbox mounts it.

**Page socket.** A team lead sandbox shares the network of the host, and a team
lead can live about 30 seconds after a host crash (ADR-0054, a dropped pi-env
link). The open page sends its Bearer token on each poll
(`web_page/page_view.js`). A team lead could then bind the loopback port and get
the token. This is inference, not run. So the page listens on a Unix socket that
no sandbox holds.

Slice 4 first reads what board slice 38 did. If the board serves the page on a
socket, the slice only proves it with a test. If not, the slice adds it, in this
order:

1. Check that the ssh of the studio forwards a laptop port to a Unix socket
   (`ssh -L 62600:<socket>`). Nobody checked this. If it does not, stop and ask the
   engineer.
2. With `--team-leads local`, the host listens on `page.sock` in the folder of the
   store, mode 600. `--page-socket <path>` moves it. The host takes no `--port`
   then, and it refuses a socket in the jobs folder or the repos folder. At a
   start, it removes a socket that no process answers.
3. `host.sh` passes no port, and the open script forwards to the socket. The
   browser address on the laptop stays `http://127.0.0.1:62600`.

With `ssh:<name>`, no team lead shares the network of the host, so the port stays.

**Old records.** A record with no `grantRule` loads with no secret. A record with a
`writable` folder is an old repo job, and it gets `noRestart`. The host saves the
changed record. It admits one input with the request id `grant-reset:<childId>`
that names what it dropped. `restart` throws the `noRestart` text, so a press of
board slice 36 states it too.

## Slice Decomposition

1. **Slice 3**: the clone.
2. **Slice 4**: the inspector folder, the sandbox requirement, and the page
   socket. It needs board slice 38.
3. **Slice 5**: the safe read. It was slice 6, in epic E1.
4. **Slice 6**: old records. It was slice 5. It needs slices 1 and 3, and board
   slice 36, so that a press restart is proved too.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 3 | `repo_workspace/repo_clone_isolation.test.ts` | Real git and real `bwrap`. A hook and a `core.hooksPath` of job A do not run in job B. No lead argv holds the mirror. A push goes to the GitHub URL |
| 4 | `workspace_inspection/workspace_inspection_tool.test.ts`, `web_page_host_sandbox.test.ts`, `web_gateway_socket.test.ts`, `priority-dev/tests/tools/test_studio_host.py`, a studio run | A rewritten header changes no bind. A start over ssh with no sandbox fails with the reason. No sandbox holds the socket, no port listens, and the laptop opens the page |
| 5 | `stop_delivery/session_read.test.ts` | Real programs. A link, a pipe, and a swap read nothing |
| 6 | `team_lead_registry/old_records.test.ts` | A seeded old record starts with no name. A press restart does the same. One message, also after a second restart |

Existing tests that pin the worktree, the writable mirror, and the `cat` commands
change. One live run of slice 3 on
the studio does a repo job with a push. It also tests whether a team lead can read
the model keys after a restart, through a file that it writes in its agent folder
or work folder. If it can, the plan gets one more slice.

## Risks & Open Questions

- A team lead with the token can push to a branch that a later job checks out. The
  token reaches every repo that it allows. This epic does not close that.
- Each job holds a full copy of its repo, and a large repo starts slower.
- An extension that a team lead writes in its agent folder, or a repo keeps in its
  work folder, may read the model keys before the board extension. Not tested.
- A team lead shares the network of the host. After slice 4, no page port is
  there for it. Its other network reach stays open.
- A record saved between slice 1 and slice 6 has no mark, so it loses its names.
