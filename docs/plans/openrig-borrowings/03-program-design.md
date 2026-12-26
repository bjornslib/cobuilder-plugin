# Program Design: openrig-borrowings, epics E0 and E1

All paths start at `priority-dev/hosts/durable/`. `consult` is not in this
session, so project memory gave no rules.

## Files

| File | Change |
|---|---|
| `secret_sharing/grant.ts` (new) | Decides the secrets and the repo of one start |
| `secret_sharing/secret_names_of_turn.ts` | Returns the engineer input of the turn and the newest engineer input |
| `team_lead_state/team_lead_state.ts` (new) | The document and its two calls |
| `team_lead_state/restore_team_leads.ts` (new) | Restores at host open, and finds missed work |
| `stop_delivery/team_lead_route.ts` | The port gains `adopt`, `running`, `close`, and `save` |
| `stop_delivery/rpc_team_lead_route.ts` | Mark, adopt, start at the first steer, stop marked processes, check the model, close cleanly |
| `steer_delivery/steer_team_lead_tool.ts` | Tells the host about each sent steer |
| `stop_delivery/child_reading.ts` | Exports the session entries, and names the newest message and its model |
| `team_lead_oversight/oversight_host.ts` | Grant check, save calls, restore at open |
| `goal_delivery/start_team_lead_tool.ts` | Reads the stored start before it starts |
| `engineer_channels/web_page_state.ts`, `web_page_host.ts` | Status from `running`. Pass the ports to the route. Skip a saved CLI task. Close the route at SIGINT and SIGTERM |
| `scenario_replay/replay_route.ts`, `test_support/oversight_modules.ts` | Add the new port calls |

## Types & signatures

```ts
// secret_sharing/grant.ts
export type EngineerTexts = { turn: string; newest: string };
export type Grant = { secrets: string[]; repo: RepoRef | null };
export function grantOf(task: string, texts: EngineerTexts): Grant; // throws, naming each name the inputs lack

// secret_sharing/secret_names_of_turn.ts
export function engineerTextsOfTurn(harness: Harness, conversationId: ConversationId, context: Context): Promise<EngineerTexts>;

// stop_delivery/team_lead_route.ts
export type LeadDescriptor = { childId: string; sessionFile: string; workDir: string; secrets: string[]; mirror?: string };
start(task, options?: { secrets?: string[]; repo?: RepoRef | null; save?(lead: LeadDescriptor): Promise<void> }): Promise<{ childId: string; sessionFile: string }>;
adopt(lead: LeadDescriptor, model?: string): void; // model is "provider/model"
running(childId: string): boolean;
close(): Promise<void>; // closes each input, waits, then kills what is left
// RouteOptions gains ports?: ProcessPort, for the stop by mark and the session file check.

// team_lead_state/team_lead_state.ts
export type SavedStop = { sessionId: string; leafId: string; messageId: string | null; readingHash: string; reading: Pick<Reading, "result" | "score_holds" | "stop_kind" | "digest"> };
export type SentSteer = { actionHash: string; text: string };
export type TeamLeadState = LeadDescriptor & { task: string; startedAt: number; lastStopAt?: number; model?: string; newest?: SavedStop; sentSteers: SentSteer[] };
export function saveTeamLead(harness: Harness, state: TeamLeadState): Promise<void>;
export function removeTeamLead(harness: Harness, childId: string): Promise<void>;
export function readTeamLeads(harness: Harness): Promise<TeamLeadState[]>; // start order

// team_lead_state/restore_team_leads.ts
export type ResumePoint = { messageId: string | null; settled: boolean };
export function resumePointOf(sessionLines: string): ResumePoint;
export function lostSteers(sessionLines: string, state: TeamLeadState): SentSteer[];
export function restoreTeamLeads(d: { harness: Harness; route: TeamLeadRoute; ports: ProcessPort; adoptInMemory(state: TeamLeadState): void; readAndAdmit(childId: string): Promise<void>; admit(text: string, requestId: string): Promise<void> }): Promise<void>;
```

## Rules

**Grant.** `turn` is the engineer input of the current turn, or empty when the
turn answers a team lead stop. `newest` is the newest engineer input of the
conversation. An engineer input starts with the web or Telegram intro.

- Allowed names are the `secret:NAME` of `newest`. The allowed repo is its
  `repo:`.
- A task that names a secret or a repo outside that set fails.
- The team lead gets the names of the task, plus the names of `turn`.
- A repo job starts only when the task names the repo. Repo names compare without
  regard to case.
- A direct call with no conversation, such as `--team-lead-task`, uses the task
  as both texts.

**Save points.** Save after the repo is ready and before the first Pi starts, and
at each stop before the input goes to the orchestrator. If the start then fails,
the host removes the entry. `saveTeamLead` and `removeTeamLead` are the only
writers.

**Restore.** `restoreTeamLeads` runs inside `startOversightHost`, after the stop
handler is set. It stops each marked process, then it adopts each team lead in
the route and in memory. It starts no Pi.

**Missed work.** The resume point is the newest `message` entry of the session
file. Pi adds other entries when it resumes, so the newest entry is not enough.

- Same message id as saved: do nothing.
- Newer and settled (an assistant message with stop reason `stop`, `length`, or
  `error`): read the stop and admit it. The request id makes a repeat harmless.
- Newer and not settled (a pending tool call, stop reason `aborted`, a user
  message, or a tool result): admit one host input, with request id
  `restore:<childId>:<messageId>`, that says the run was cut off.

**Lost steers.** The host adds each sent steer to `sentSteers`, and clears the
list at each saved stop. At a restore, a steer is lost when no user message after
the saved stop holds its text. Compare both texts after redaction. For each lost
steer, retire its authorization record, so it can be sent again. Then admit one
host input, with request id `restore-steer:<actionHash>`.

**Mark and stop.** The route starts each team lead with the environment entry
`PRIORITY_TEAM_LEAD=<childId>`. To stop a team lead, kill each process whose
`/proc/<pid>/environ` holds that exact entry.

**Start at first steer.** Before a Pi starts for an adopted or exited team lead,
stop its marked processes. Start Pi with `--provider` and `--model` from the
saved model, unless `--pi-arg` names a model. After the start, send `get_state`.
If the model differs from the expected one, close the process and fail with both
model names.

## Call stack

```
startOversightHost
  -> route.onStop(handler)
  -> restoreTeamLeads
       -> readTeamLeads
       -> stop marked processes
       -> route.adopt, memory entry (ref, newest, started)
       -> resumePointOf -> readAndAdmit | admit
steer_team_lead -> steerTeamLead -> route.steer
  -> (no process) stop marked processes, launch, get_state -> prompt
```

## Test plan

| Slice | Test files | What they assert |
|---|---|---|
| 1 | `secret_sharing/grant.test.ts`, `secret_names_of_turn.test.ts` | A model-only name or repo fails with its name, and opens no process. Named ones still arrive |
| 2 | `team_lead_state/team_lead_state.test.ts`, `oversight_host_restore.test.ts` | A killed and reopened host lists each team lead, knows it in the gate, and starts no second lead for the same task |
| 3 | `stop_delivery/rpc_team_lead_route_restore.test.ts` | A steer after adopt opens one process with the same session file, folder, names, mirror, and model. A wrong model sends nothing. A host stop closes each input |
| 4 | `team_lead_state/restore_team_leads.test.ts` | Each of the three resume cases, a lost steer, and no repeat on a second restart |
| 5 | A probe report | The live restart on the team lead machine |

Two tests of an earlier slice pin the old grant rule: a task name that your input
does not hold was granted. RED replaces both with the new rule.

## Least confident decisions

1. **Start at the first steer, not at host open.** A resumed Pi does nothing
   until it gets a prompt. A local check with Pi 1.11.0 showed this.
2. **The grant comes from your newest input.** A follow-up team lead for an older
   goal can fail, and then you name the secret again.
3. **A changed model refuses the restore** unless `--pi-arg` names a model. Pi
   can fall back to another provider with only a warning.
4. **Stop old processes by an environment mark.** Pi renames its process to `pi`,
   so a command line pattern cannot find it. A command that clears its own
   environment escapes the mark.
5. **A run cut off during a tool call resumes.** pi-ai 1.8.0 adds "No result
   provided" for such a call. Slice 5 proves it on the team lead machine.
