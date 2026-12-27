# Epic Technical Solution Design: E1, team lead state

Feature: openrig-borrowings
Epic ID: openrig-borrowings/E1

## Scope and Intent

A team lead comes through a restart on the same session and model. The host reads
its session file safely, finds what it missed, and reports a lost steer.

The board branch already saves a record of each team lead, adopts it at host open,
keeps its newest Reading, and starts it with `restart_team_lead`. Board slice 36
starts a stopped team lead on an Allow press. This epic builds none of that again.
It adds no new store of team lead state.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `stop_delivery/session_read.ts` (new) | The one read of a session file | 6 |
| `stop_delivery/child_reading.ts`, `transcript_lookup/session_transcript_tool.ts`, `steer_delivery/steer_sent_once.ts` | Read through it | 6 |
| `stop_delivery/team_lead_route.ts`, `rpc_team_lead_route.ts` | Model at start and restart, mark, stop, clean close | 7, 8 |
| `stop_delivery/model_check.ts` (new), `coding_harness/pi/` | Model list and exact match | 7 |
| `steer_delivery/steer_team_lead_tool.ts` | Start a stopped team lead before the send | 8 |
| `engineer_channels/web_page_host.ts` | Close the route at a host stop. Warn for a path under `/tmp` | 8, 10 |
| `team_lead_registry/missed_work.ts` (new), `steer_delivery/authorization_record.ts` | Catch-up and lost steers | 9 |
| `secret_sharing/team_lead_launch.sh`, `team_lead_sandbox/sandbox_argv.ts` | Job `tmp` folder at `/tmp` | 10 |
| `team_lead_registry/live-restart-record.md` (new) | The report | 11 |

## Types & Signatures

```ts
// stop_delivery/session_read.ts
export function readSessionFile(ports: ProcessPort, file: string): Promise<string>;
export function copyForReader(ports: ProcessPort, file: string, hostDir: string): Promise<string>;

// TeamLeadRecord gains model?: string. StartedProcess gains model?: string.
close?(): Promise<void>;

// coding_harness adapter, added members
modelListArgs(): string[];
modelListed(output: string, model: string): boolean;

// authorization record gains text?: string and lostAt?: number.

// team_lead_registry/missed_work.ts
export type ResumeState = "same" | "settled" | "cut off";
export function resumeStateOf(session: string, savedLeafId: string | undefined): ResumeState;
export function lostSteers(session: string, savedLeafId: string, records: AuthorizationRecord[]): AuthorizationRecord[];
export function catchUpTeamLeads(d: CatchUpDeps): Promise<void>;
```

**Safe read.** The command is `dd if=<file> iflag=nofollow,nonblock status=none`. A
test and then a `cat` is not enough, because the team lead can swap the file
between them. `priority read` reads a copy under `<jobsRoot>/.host/<childId>/`,
which no sandbox binds.

**Model.** The host saves the model that it chose at the start. It never reads a
model from a session file. A restart removes model flags from `--pi-arg`, checks
the exact id in the model list, and passes the saved model. A record with no model
takes the model of the host, and the host says so.

**Wake.** The steer tool starts a team lead that does not run, then sends. It uses
the start path of board slice 36. A Board steer alone starts nothing.

**Mark and stop.** The route starts each team lead with
`PRIORITY_TEAM_LEAD=<childId>`. Before a restart, it kills each process whose
`/proc/<pid>/environ` holds that entry. At a host stop, it closes each input, waits,
and then kills what is left.

**Missed work.** The saved leaf is in the newest Reading of the waiting state. A
settled assistant message after it gives one stop read. A request id makes a
repeat harmless. A run that was cut off gives one input,
`restore:<childId>:<messageId>`.

**Lost steer.** A sent record after the saved stop, whose text no user message
holds, gets `lostAt`. The host keeps the record and admits one input,
`restore-steer:<actionHash>`. The steer tool accepts a new send when `lostAt` is
set.

**Job files.** The launch script binds `<jobsRoot>/<childId>/tmp` at `/tmp` for a
team lead only. The inspector and git sandboxes keep a memory `/tmp`.

## Slice Decomposition

1. **Slice 6**: the safe read. It comes first, because it is a security fault.
2. **Slice 7**: the saved model and the check.
3. **Slice 8**: the wake, the mark, and the clean close.
4. **Slice 9**: the catch-up and the lost steers.
5. **Slice 10**: job files on disk.
6. **Slice 11**: the live report.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 6 | `stop_delivery/session_read.test.ts` | Real programs. A link, a pipe, and a swap read nothing |
| 7 | `stop_delivery/model_check.test.ts`, `rpc_team_lead_route_model.test.ts` | The saved model wins. An unlisted model starts nothing |
| 8 | `steer_delivery/steer_wake.test.ts`, `rpc_team_lead_route_stop.test.ts` | One start, one send. A marked process is gone. A host stop closes each input |
| 9 | `team_lead_registry/missed_work.test.ts` | Each resume state, one lost steer, no repeat on a second restart |
| 10 | `secret_sharing/team_lead_launch_sandbox.test.ts` | The job `tmp` folder is at `/tmp` |
| 11 | A studio run | The report states each figure, or why it could not |

A restart test kills a real child process with `SIGKILL` and opens the same store.
Test scenes that answer `cat` also answer the new command.

## Risks & Open Questions

- The restart tests of 2026-12-26 ran Pi 1.11.0 with a stub model
  (`docs/plans/openrig-borrowings/restore-and-resume.md`). The studio version is
  not known.
- A command that clears its environment escapes the mark.
- A steer that Pi only queued is lost when Pi dies.
- A lost Board steer is not reported. The post stays on the board.
- A job `tmp` folder on disk keeps stale lock files.
