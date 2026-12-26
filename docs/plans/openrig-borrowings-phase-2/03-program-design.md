# Program Design: openrig-borrowings, epics E7 and E2 to E6

All paths start at `priority-dev/hosts/durable/`. These slices build after the
first plan (`docs/plans/openrig-borrowings`). They use its grant rule, its
`TeamLeadState`, and its safe read, `stop_delivery/session_read.ts`. The
`consult` tool is not in the planning session, so project memory gave no rules.
Each epic design holds the detail.

## Files

| Epic | New | Main changes | Slices |
|---|---|---|---|
| E7 | `web_settings/`, `secret_sharing/sub_agent_files.ts`, `sub_agents/` | Route, web gateway, launch script, Settings tab, `test_support/web_page_preview.ts` | 1 to 3 |
| E2 | `open_ask.ts`, `escalation_watch.ts`, `closed_item.ts`, `later_facts.ts` | Items, press, answer routes, Telegram, exit signal | 4 to 6 |
| E3 | `day_report/` | Steer text in the record, day route, Day report tab | 7, 8 |
| E4 | `own_session_entries.ts`, `team_lead_status.ts`, `session_stats.ts`, `rpc_requests.ts` | `session_read.ts`, route activity, state route, rows | 9, 10 |
| E5 | `done_check/`, `silent_stop.ts` | Stop handler, quoted stop, restore, rows | 11 to 13 |
| E6 | `team_file/`, `team_file_dialog.js` | Web gateway, confirmed start | 14, 15 |

## Types & signatures

Only the types that more than one epic uses.

```ts
// attention_notification (E2, used by E3 and E5)
export type ItemKind = "gate" | "question" | "process-exit";
export type AttentionItem = {
  childId: string; level: AttentionLevel; kind?: ItemKind;   // absent reads as "gate"
  verdict?: "ASK" | "DENY"; ruleId?: string;                 // gate only
  actionHash: string; readingHash: string;
  number?: number; time?: number; text?: string; reason?: string;
  label?: "Silent stop";
};
export type ClosingReason = "allowed" | "denied" | "answered" | "withdrawn" | "overtaken" | "team lead ended";
export type ClosedItem = { item: AttentionItem; reason: ClosingReason; by: "engineer" | "host"; closedAt: number; answer: string };

// team_lead_state (E1 type, extended by E2, E4, E5, E6)
closedAs?: "team lead ended";
line?: string;
stats?: SessionStats & { at: number };
goal?: string; check?: string; baseCommit?: string;
checkResult?: CheckOutcome & { state: "running" | "met" | "not met"; leafId: string; at: number };
silentReported?: string;
// Every change goes through updateTeamLead of E1.

// stop_delivery/team_lead_route.ts (E1 type, extended by E7, E2, E4, E6)
start(task: string, options?: { secrets?: string[]; repo?: RepoRef | null; model?: string;
  subAgentModel?: string; save?(lead: LeadDescriptor & { model: string }): Promise<void> }): Promise<{ childId: string; sessionFile: string }>;
activity?(childId: string): LeadActivity | undefined;
stats?(childId: string): Promise<SessionStats | null>;
onExit?(handler: (exit: { childId: string }) => void | Promise<void>): void;

// web_settings (E7, used by E6)
export type WebSettings = { version: 1; models: Partial<Record<"orchestrator" | "teamLead" | "subAgent", string>>; repos: string[] };

// POST /api/answer body (E2)
type AnswerBody = { text: string; requestId: string; childId?: string; itemNumber?: number };
```

An item answer reaches the orchestrator as the channel intro, then
`About attention item #N, a <kind> item about team lead <id>: <typed words>`.
Code supplies the kind and the id.

## Call stack

```
stop from the route
  -> readStop (session_read.ts)          -> save the stop, line, stats
  -> run the check (done, with a check)  -> save checkResult
  -> admit the quoted stop with the goal row

orchestrator answer "Escalate: ..."
  -> escalation_watch -> openAsk -> page and Telegram
  -> POST /api/answer {itemNumber} -> answerItem -> closeItem -> host input

team file
  -> POST /api/team-file -> parseTeamFile -> card and hash
  -> confirm -> startConfirmedJob -> assertRepoListed -> learnSecrets -> route.start

timer each minute  -> reportSilentStops -> openAsk (label "Silent stop")
timer each 30 s    -> report delivery -> buildDayReport -> Telegram
```

## Grant guard

| Path | Guard | Slice |
|---|---|---|
| Item answer, web or Telegram | Item number and typed words. No item text, no unknown `childId` | 4 |
| Forwarded Telegram message | Not read | 4 |
| Settings page | Only the web gateway writes. The list limits, the sub agent model is a default | 1 to 3 |
| `Check:` line | `Goal:` inputs only | 11 |
| Silent stop item | Code text. No steer | 13 |
| Restore | Saved names, model, and check only. Nothing from a session file | 1, 11 |
| Team file | Nothing before the confirm of a card that shows each name | 14, 15 |

## Test plan

Command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`.
No test uses the network. The test files of each slice are in the test plan of
its epic design, and each rubric names them.

| Slices | Proof | Platform |
|---|---|---|
| 1 to 3 | Fake route and process port, the real launch script | Launch test on Linux |
| 4 to 8 | Scripted model, fake route, fake Telegram, fake clock | Restart test on Linux |
| 9 | Real programs: a link, a pipe, a growing file | Linux, GNU `dd`, `mkfifo` |
| 10, 12, 13 | Fake route and clock | Any, but see below |
| 11 | Real bubblewrap, real git, a host kill | Linux, `bwrap`, `/proc` |
| 14, 15 | Parser cases, fake route | Any, but see below |

Run the full suite on Linux, because tests of the first plan need `/proc`. The
engineer works on macOS, and the team lead machine is Linux. Browser checks use
`test_support/web_page_preview.ts` on a fake machine.

## Least confident decisions

1. **An answered item gives the orchestrator little context.** It gets the kind
   and the team lead only. With two open questions about one team lead, it can
   mix them.
2. **A forwarded Telegram message is not read.** You may want to forward your own
   notes.
3. **Escalation is a text prefix.** `**Escalate:**`, or words before it, opens no
   item.
4. **The done check trusts a model reading of "done".** A missed done runs no
   check.
5. **The silent stop after a restart.** Each team lead that is not done can open
   an item 30 minutes after its last stop.
6. **Sub agent defaults copy the built-in prompts.** A later package version can
   differ.
7. **Seven report sections.** "Held back" repeats some lines of other sections.
