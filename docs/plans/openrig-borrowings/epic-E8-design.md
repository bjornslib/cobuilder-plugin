# Epic Technical Solution Design: E8, done check

Feature: openrig-borrowings
Epic ID: openrig-borrowings/E8

## Scope and Intent

A job shows met only after the host ran the check of the engineer, and it passed.
His goal words travel with each stop. A team lead that stays idle for 30 minutes,
not done and with no open item, gives one item.

Board E8 makes the orchestrator give the done criteria to a team lead. It does
not carry his own words with each stop, and no code checks them.

Only he writes a check, in a `Goal:` message that he typed. Only the host runs it,
in a sandbox with no secrets and no model keys. No model decides met. The epic adds
no retry, no time setting, and no check for a team file.

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

| Path | Change | Slice |
|---|---|---|
| `done_check/goal_input.ts` (new) | The goal of a `Goal:` message, and its save | 28 |
| `done_check/done_check.ts`, `check_sandbox.ts`, `check_sandbox.sh`, `check_overlay.js` (new) | Goal, check, and run | 27 |
| `team_lead_oversight/oversight_host.ts`, `team_lead_registry/` | Save goal, check, and result. Run at a done stop | 27 |
| `stop_delivery/team_lead_data_quote.ts` | Result row and goal row | 27, 28 |
| `priority-dev/agents/orchestrator.md` (board slice 27) | What the rows mean | 27, 28 |
| `engineer_channels/web_page_state.ts`, `engineer_channels/web_page/page_view.js`, `conversation_pane.js` | Check line | 27 |
| `attention_notification/silent_stop.ts` (new) | Silent stop | 29 |
| `team_lead_board/blocker_threads.ts` | Keep the time of each blocker thread and whether it has a reply. Today it holds the raiser only | 29 |
| `goal_delivery/held_start.ts` | A held start keeps its goal and check | 27 |

## Types & Signatures

```ts
export type Goal = { goal: string; check?: string };
export function goalOfInput(input: string): Goal | undefined;
export function goalForStart(inputs: string[], leads: { childId: string; goal?: string; check?: string }[]): Goal | undefined;
export function checkArgv(o: { nvmDir: string; readOnly: string[]; readWrite: string[]; cwd: string; inner: string[] }): string[];
export function runDoneCheck(setting: CheckSetting, o: { workDir: string; command: string }): Promise<CheckOutcome & { state: "met" | "not met" }>;
// TeamLeadRecord gains goal?, check?, baseCommit?, checkResult?, silentReported?
export function silentLeads(leads: SilentFacts[], withOpenItem: Set<string>, now: number): string[];
```

**Goal.** Only an engineer entry whose body starts with `Goal:` counts. A forwarded
message is no engineer entry after slice 6. `Check:` counts only at the start of a
line. Two such lines fail the start. An item answer is no goal input.

**Goal of a job.** A start takes the goal of the `Goal:` message that started its
turn. A turn about one team lead passes on the goal and check of that team lead.
Such a turn is its stop, its blocker, or your answer on its item. A turn that
points to two different goals starts nothing and says why. Each other start gets
no goal and no check. A held start keeps the goal and check of its turn, and the
press uses them (`goal_delivery/held_start.ts`, slice 27).

**A check needs a repo job.** A start with a check and no `repo:` in its task
starts nothing, and the reply says why.

**Base copy.** For a repo job, the host makes a base clone from its own mirror at
the start, into `<jobDir>/check/base`, with no token. No sandbox of a team lead
binds that folder.

**Run.** A first sandbox copies the committed work into `<jobDir>/check/copy`. A
second sandbox puts the test and script files of the base over the copy, then runs
the command. The script uses `env -i`, so no host variable reaches the run. Work
that is not committed gives `not met`. The run ends after 10 minutes. Only exit 0
gives `met`. The page flags each replaced file.

**Stop path.** The host saves the stop, runs the check for a done Reading, saves the
result for that leaf, and then admits the stop. After a restart, a result that still
says running runs again.

**Goal row.** `engineerGoal` and `doneCheck` come before `reading:`, as escaped JSON
on one line. Only `met` means that a job with a check is met.

**Silent stop.** One `question` item with the label "Silent stop" for each stop. No
item opens while a check runs, or for an ended team lead. A team lead that the host
did not start in this run gives no item until it runs again. So a studio stop gives
none. The item names the newest blocker thread that the team lead raised and that
has no reply (board slice 28). The idle time starts when the turn in progress of
board slice 37 ends.

## Slice Decomposition

1. **Slice 27**: goal, check, run, result, and page. It needs slices 8, 14, and 26.
2. **Slice 28**: the goal row. It needs board slice 27. It is built before slice 27, so it
   also holds `goalOfInput` and the saved `goal` of a team lead. The row holds his words
   word for word, with a `Check:` line too. Slice 27 adds the check, the held start, and
   the refusal of a turn with two different goals.
3. **Slice 29**: the silent stop. It needs slices 21, 26, and 27, and board slices
   28 and 37.

## Test Plan

| Slice | Test files | What they assert |
|---|---|---|
| 27 | `goal_input.test.ts`, `check_sandbox.test.ts`, `done_check.test.ts`, `oversight_host_done_check.test.ts` | Real `bwrap` and git: no parent variable, no vault, changed tests replaced, one run for one leaf |
| 28 | `team_lead_data_quote.test.ts` | The goal row, forged rows, no grant from a stop |
| 29 | `silent_stop.test.ts`, `oversight_host_silent_stop.test.ts` | Each exclusion, one item, the blocker thread, no item after a restart |

Slices 27 and 28 each need one blind pass on the changed prompt, with its
transcript.

One live run on the studio proves slice 27. A real repo job reads `met`, and a
failing check reads `not met`. Its record is
`docs/plans/openrig-borrowings/live/slice-27-record.md`.

## Risks & Open Questions

- A team lead can still pass a check falsely, because the code under test is its
  own. A job with no repo can take no check.
- A goal that changes tests or scripts cannot pass.
- The network stays open for the run.
- The done trigger is a model reading. A missed done runs no check.
- The sleep rule of board slice 37 keeps the studio awake for 2 hours after a
  stop, which covers one check. A studio stop from outside cuts a check, and it
  runs again after the start.
- A studio stop removes each `node_modules` folder. A check that needs one must
  install it first.
- With `--team-leads local`, the check runs on the machine of the host, and the
  network is open. Only the page token protects the web page from it.
- A team lead that waits on a teammate can give a silent item after 30 minutes.
