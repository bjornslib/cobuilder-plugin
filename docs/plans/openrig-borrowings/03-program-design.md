# Program Design: openrig-borrowings

All paths start at `priority-dev/hosts/durable/`. The signatures are predictions.
Board slices 26 to 31, 36, and 37 were built after this plan, and they changed several of these
files first. Read each file again before you build. The `consult` tool was not in
the planning session. Each epic design holds the detail.

## Files

| Epic | New | Main changes | Slices |
|---|---|---|---|
| E0 | `lead_threads/`, `stop_delivery/digest_runner.ts`, `src/priority/reading/rolling_digest.py` | Stop handler, steer tool, steer rules, board wake, prompts, conversation view, stop reader | 1 to 5 |
| E1 | `goal_delivery/held_start.ts` | `engineer_grant.ts`, `telegram_channel.ts`, `telegram_gateway.ts`, oversight host, press, item card | 6, 7 |
| E2 | `stop_delivery/session_read.ts` | `repo_workspace/`, launch builder, route, inspection tool, harness adapter, team lead records, web page host flags | 8 to 11 |
| E3 | `model_check.ts`, `team_lead_registry/missed_work.ts` | Route, restart, steer tool, harness adapter, launch script | 12 to 16 |
| E4 | `host_config/`, `coding_harness/pi/sub_agents/` | `host_models.ts`, web gateway, Settings tab, `deploy.sh` | 17 to 19 |
| E5 | `open_ask.ts`, `escalation_watch.ts`, `closed_item.ts`, `later_facts.ts` | Items, press, answers, Telegram, exit signal | 20 to 22 |
| E6 | `day_report/` | Board send records, day route, Day report tab | 23, 24 |
| E7 | `own_session_entries.ts`, `team_lead_status.ts` | Session read, adapter, state route, rows | 25, 26 |
| E8 | `done_check/`, `silent_stop.ts` | Stop handler, quoted stop, prompt, rows | 27 to 29 |
| E9 | `team_file/`, `team_file_dialog.js` | Web gateway, confirmed start | 30, 31 |

## Types & signatures

Only the types that two or more epics use.

```ts
// secret_sharing/engineer_grant.ts (E1; used by the press, E9)
// Today `turn` holds the names of the turn, and `secrets` every typed name. E1 renames
// `turn` to `secrets`, and the old `secrets` to `named`. So `secrets` changes its meaning.
export type EngineerGrant = {
  typed: boolean;       // the engineer started the turn
  secrets: string[];    // names in the message that started the turn
  repos: Set<string>;   // repos in that message
  named: Set<string>;   // every name that he typed, for the grant item only
};
export type Missing = { secrets: string[]; repo: RepoRef | null };
export function missingGrant(task: string, grant: EngineerGrant): Missing | null;

// host_config/config_file.ts (E4; used by E9 and by chief-orchestrator)
export type HostConfig = { version: 1; repos: string[];
  models: Partial<Record<"orchestrator" | "teamLead" | "subAgent", string>> };

// attention_notification/attention_item.ts (E1, E5; used by E6 and E8)
export type ItemKind = "gate" | "question" | "process-exit" | "board-post" | "grant";
export type AttentionItem = {
  childId?: string; level: AttentionLevel; kind?: ItemKind;
  verdict?: "ASK" | "DENY"; ruleId?: string;
  actionHash: string; readingHash: string;
  number?: number; time?: number; text?: string; reason?: string;
  label?: "Silent stop";
};

// stop_delivery/team_lead_route.ts (E2, E3; used by E4, E7, E8, and E9)
export type TeamLeadRecord = {
  childId: string; task: string; sessionFile: string; secrets: string[];
  writable: string[]; startedAt: number; name?: string;   // as today
  grantRule?: 1;        // E2: saved under the grant rule
  noRestart?: string;   // E2: why this record never starts again
  model?: string;       // E3: "provider/model", chosen by the host
  subAgentModel?: string; // E4
};
start(task: string, options?: { secrets?: string[]; model?: string;
  subAgentModel?: string; onStarted?(lead: StartedProcess): Promise<void> }): Promise<StartedProcess>;
workFolder?(childId: string): string | undefined;   // E2
close?(): Promise<void>;                            // E3
onExit?(handler: (exit: { childId: string }) => void | Promise<void>): void; // E5

// coding_harness/coding_harness.ts, new members
modelOf, modelListArgs, modelListed                     // E3
session.resumeStateOf                                   // E3
session.entries, statsLine, LeadSignal kind "stats"     // E7
// session.workFolder is removed                        // E2
```

A missing `kind` reads as `gate`, or as `board-post` when the item has no
`childId`.

## Call stack

```
start_team_lead
  -> engineerGrant -> missingGrant
  -> none missing: startNamed -> route.start
  -> missing: holdStart -> openAttention(kind "grant") -> notifier
press allow on a grant item
  -> claim the held start -> startNamed -> close item -> host input

host open
  -> adoptTeamLeads (grant mark, noRestart)
  -> catchUpTeamLeads -> session_read -> readAndAdmit | admit

stop of a team lead (E0)
  -> post to the lead thread -> host input -> page
  -> later: rolling digest -> assessment -> page, and the next input

steer_team_lead(name, text)
  -> steer gate: ASK or DENY starts nothing
  -> post to the lead thread
  -> not running: stop marked processes -> check model -> route.restart
  -> route.steer
```

The press of board slice 36, `restart_team_lead`, and this steer path share one
restart, so they start one process.

## Grant guard

| Path | Guard | Slice |
|---|---|---|
| Task of the orchestrator | Names of the starting message only | 6 |
| Board notice, blocker, tool result, team lead stop | Give nothing | 6 |
| Forwarded or bot Telegram message | Not an engineer input | 6 |
| Press on a grant item, on the page or with `/allow <code>` | Exactly the names on the item, one start | 7 |
| Forwarded or bot `/allow` | Presses nothing | 7 |
| Restart of an old record | No secret, no token | 11 |
| Config file | Lists only limit. It grants nothing | 18 |
| Item answer | Item text made inert. Only your words can grant | 20 |
| Team file | Nothing before the confirm of a card that shows each name | 30, 31 |
| Command line | `--team-lead-task` grants its own start only | 7 |

## Test plan

Command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`. No
test uses the network. Each epic design names its test files.

| Slices | Proof | Platform |
|---|---|---|
| 1 to 5 | Fake route and reader. Blind runs with real models (2), a live run (3), a load run (4), long real stops (5) | Any |
| 6, 7 | Real board path, real web and Telegram gateways, fake route | Any |
| 8 to 11 | Real git, real programs, the real launch script | Linux, `bwrap` |
| 12 to 14 | Fake machine, scripted harness adapter, a killed host process | Linux, `/proc` |
| 15 | The real launch script in a sandbox | Linux, `bwrap` |
| 16 | A live run on the studio, with a studio stop | Studio |
| 17 to 31 | Fake ports, fake clock, fake Telegram | Any. Slice 27 needs Linux and `bwrap` |

The test that finds no Pi fact outside the adapter (board slice 34) must still
pass. The prompt test of board E8 must still pass after each prompt change.

Slices 3, 7, 8, 9, 16, 17, 19, 20, 22, 24 to 27, and 31 also need a live run. Each
epic design names it. Its record is `live/slice-<N>-record.md` in this folder.

## Least confident decisions

1. **One message, one grant.** A second message that you send while the
   orchestrator works gives nothing until you press.
2. **A clone for each job.** It costs disk and time. A read-only shared object
   store is the other choice, and it has more ways to fail.
3. **An old repo job never starts again.** Its worktree needs the old mirror.
4. **One safe read with `dd`.** It needs GNU `dd` on the team lead machine.
5. **A stopped team lead starts on a steer of the orchestrator.** A steer of a
   Board post does not start it.
6. **30 seconds before an exit item.** A studio stop from outside can end a team
   lead before the host. Nobody has measured the order.
