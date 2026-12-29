# Epic Technical Solution Design: E3, team lead state

Feature: openrig-borrowings
Epic ID: openrig-borrowings/E3

## Scope and Intent

A team lead comes through a host restart and a studio stop on the same session and
model. The host finds what it missed and reports a lost steer.

The host already saves a record of each team lead, adopts it at host open, keeps
its newest Reading, and starts it with `restart_team_lead`. Board slice 36 starts a
stopped team lead on an Allow press. It covers a press only. This epic builds none
of that again. It adds no new store of team lead state.

A studio stop ends each team lead process. It can lose the writes of the last
seconds, in the store and in a session file.

Epic E0 comes first since 2026-12-29. Its slice 1 gives each stop at once, and its
slice 2 lets a steer start a stopped team lead. So slice 13 here adds what is left:
the mark, the clean stop, and the notice of a dropped wake between team leads. Slice
14 uses the stop input of slice 1.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `stop_delivery/team_lead_route.ts`, `rpc_team_lead_route.ts` | Model at start and restart, mark, stop, clean close | 12, 13 |
| `stop_delivery/model_check.ts` (new), `coding_harness/coding_harness.ts`, `coding_harness/pi/` | Chosen model, model list, exact match, model flags | 12 |
| `model_settings/host_models.ts` | The Pi flag parsing of `teamLeadModel` moves to the adapter | 12 |
| `team_lead_oversight/oversight_host.ts` | Save `model` in the record. The host builds that record field by field | 12 |
| `steer_delivery/steer_team_lead_tool.ts`, `team_lead_registry/restart_team_lead_tool.ts`, `waiting_lead/waiting_state.ts` | One restart for the tool, the press, and a steer | 13 |
| `secret_sharing/team_lead_launch.ts`, `team_lead_launch.sh` | Team lead mark | 13 |
| `board_wake/lead_steers/lead_steers.ts`, `board_wake/board_wake.ts` | One message for a dropped Board steer. `board_wake.ts` gives it the way to send an input | 13 |
| `engineer_channels/web_page_host.ts` | Close the route at a host stop. Warn for a path under `/tmp` | 13, 15 |
| `team_lead_registry/missed_work.ts` (new), `team_lead_oversight/oversight_host.ts`, `steer_delivery/authorization_record.ts` | Catch-up and lost steers | 14 |
| `waiting_lead/waiting_state.ts` | Save the leaf id at each stop, before the reading | 14 |
| `coding_harness/coding_harness.ts`, `coding_harness/pi/pi_session.ts` | `resumeStateOf` on the session reader | 14 |
| `secret_sharing/team_lead_launch.sh` | Job `tmp` folder at `/tmp` | 15 |
| `docs/plans/openrig-borrowings/live/slice-16-record.md`, from the repo root (new) | The report | 16 |

## Types & Signatures

```ts
// TeamLeadRecord gains model?: string. StartedProcess gains model?: string.
close?(): Promise<void>;

// coding_harness adapter, added members
modelOf(hostModel: string, extraArgs: string[]): string;
modelListArgs(): string[];
modelListed(output: string, model: string): boolean;
providerListCommand(model: string): string[] | undefined; // a second list, when the first lacks the model

// session reader, added member
resumeStateOf(text: string, savedLeafId: string | undefined):
  { state: "same" | "settled" | "cut off"; messageId?: string };

// authorization record gains text?: string and lostAt?: number.

// team_lead_registry/missed_work.ts
export function lostSteers(session: SessionReader, text: string, savedLeafId: string,
  records: AuthorizationRecord[]): AuthorizationRecord[]; // uses holdsSteer
export function catchUpTeamLeads(d: CatchUpDeps): Promise<void>;
```

**Model.** The host saves the model that it chose at the start. It never reads a
model from a session file. Today a restart passes the model that the host has now.
With slice 12, a restart passes the saved model, and the Pi adapter drops the model
flags of `--pi-arg`. The host checks the exact id in the model list first. A record
with no model takes the model of the host, and the host says so.

**Two lists.** Pi starts on an OpenRouter model that its own list lacks, such as a
new one. So when the list of Pi lacks an `openrouter/` model, the check reads the
public list of OpenRouter (`https://openrouter.ai/api/v1/models`, with no key) on the
team lead machine. A model in neither list starts nothing. A first list that fails, or
a second one that is needed and fails, starts nothing. The list of Pi runs through the
launch of that team lead, because it holds only models with a key. A first start is
not checked.

**Wake.** The steer tool starts a team lead that does not run, then sends. It uses
the same single restart as the press of board slice 36 and `restart_team_lead`, so
two paths start one process. A Board steer alone starts nothing, also the wake of
a blocker reply. The steer gate decides first. A steer that it asks or denies
starts no process and sends nothing, and the reply gives the rule.

**Dropped Board steer.** Today `board_wake/lead_steers/lead_steers.ts` drops a
steer to a team lead that does not run, with no notice. With slice 13, the host
admits one input to the orchestrator, with the request id
`board-steer-dropped:<childId>:<threadId>:<messageId>`. It names the team lead and
the thread, so the orchestrator can steer it, which starts it.

**Mark and stop.** The launch gives each team lead
`PRIORITY_TEAM_LEAD=<childId>`. Before a restart, the route kills each process
whose `/proc/<pid>/environ` holds that entry. At a host stop, it closes each input,
waits at most 10 seconds, and then kills what is left. The idle guard of board
slice 37 ends the host this way before it stops the studio.

**Missed work.** The host saves the leaf id at each stop, before the reading. Today
only a finished reading holds it, and a new stop deletes that one. A
settled assistant message after it gives one stop read. A request id makes a
repeat harmless. A run that was cut off gives one input,
`restore:<childId>:<messageId>`. After a studio start, each team lead that was in a
run gives this input once.

**Lost steer.** A sent record after the saved stop, whose text no user message
holds, gets `lostAt`. The host keeps the record and admits one input,
`restore-steer:<actionHash>`. The steer tool accepts a new send when `lostAt` is
set. A read that fails marks no steer lost. A studio stop can cut the session
file, so a steer can look lost when the
team lead got it.

**Job files.** Session files and work folders sit in the jobs root today, which
`--sandbox` requires. The launch script binds `<jobsRoot>/<childId>/tmp` at `/tmp`
for a team lead only. The host warns at its start for each folder option under
`/tmp`: `--jobs-root`, `--repos-root`, `--agent-template`, `--nvm-dir`, `--sandbox-ro`,
and `--home`. The inspector and git sandboxes keep a memory `/tmp`. A
studio stop removes each `node_modules` folder, also in a work folder.

## Slice Decomposition

1. **Slice 12**: the saved model and the check.
2. **Slice 13**: the wake, the dropped steer message, the mark, and the clean close.
   It needs board slices 29 and 36.
3. **Slice 14**: the catch-up and the lost steers.
4. **Slice 15**: temporary files on disk.
5. **Slice 16**: the live report. It uses `deploy.sh` and `on_start.sh` of board slice
   35.

The safe read of a session file is now slice 10, in epic E2.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 12 | `stop_delivery/model_check.test.ts`, `rpc_team_lead_route_model.test.ts` | The saved model wins. An unlisted model starts nothing |
| 13 | `steer_delivery/steer_wake.test.ts`, `rpc_team_lead_route_stop.test.ts` | One start, one send, also with a press at the same time. One message for a dropped blocker wake, also after a restart. A marked process is gone. A host stop closes each input |
| 14 | `team_lead_registry/missed_work.test.ts` | Each resume state, one lost steer, no repeat on a second restart |
| 15 | `secret_sharing/team_lead_launch_sandbox.test.ts` | The job `tmp` folder is at `/tmp` |
| 16 | A studio run | A host restart and a studio stop. The report states each figure, or why it could not, and whether a restarted team lead still has its Pi packages |

A restart test kills a real child process with `SIGKILL` and opens the same store.
The harness contract test gives the new members to the scripted adapter too.

## Risks & Open Questions

- The restart tests of 2026-12-26 ran Pi 1.11.0 with a stub model
  (`docs/plans/openrig-borrowings/restore-and-resume.md`). The studio version is
  not known.
- A command that clears its environment escapes the mark.
- A steer that Pi only queued is lost when Pi dies.
- A lost Board steer is not reported. The post stays on the board.
- A job `tmp` folder on disk keeps stale lock files.
- `team_lead_launch.sh` copies the agent template only when the agent folder is
  missing. A studio stop removes `node_modules` folders (ADR-0057). The
  `on_start.sh` of board slice 35 installs the template again, and not the copy in
  a job folder. Board slice 36 copies the packages of the template again when a
  copy is not complete. The live report of slice 16 confirms it.
