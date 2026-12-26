# Epic Technical Solution Design: E5, done check

Feature: openrig-borrowings-phase-2
Epic ID: E5

## Scope and Intent

A job shows met only after the host ran the check of the engineer, and it
passed. The goal words of the engineer travel with each stop. A team lead that
stays idle for 30 minutes, not done and with no open item, gives one item.

Only the engineer writes a check. Only the host runs it, in a sandbox with no
secrets and no model keys. No model decides met.

**Grant guard.** A check comes only from a `Goal:` input that the engineer typed.

- The orchestrator task, team lead text, a team file, and a session file set no
  check.
- A forwarded Telegram message is not read (E2, slice 4).
- An item answer starts with `About attention item`, so it is no goal input. The
  host builds it with no model text (E2).
- A restore runs the check that the host saved. It reads no check from a session
  file.
- The goal row of a stop grants nothing, and the silent stop item grants nothing.

The epic adds no retry of a check, no time setting, and no check for a team file.

It depends on E1 (saved state and restore), E2 (items with a kind and a closing
reason), and E4 (status and `updateTeamLead`).

## Files Touched

All paths start at `priority-dev/hosts/durable/`.

Slice 11:

- New: `done_check/goal_input.ts`, `done_check/done_check.ts`,
  `done_check/check_sandbox.ts`, `done_check/check_sandbox.sh`,
  `done_check/check_overlay.js`, and their tests.
- Changed: `team_lead_oversight/oversight_host.ts`,
  `team_lead_state/team_lead_state.ts`, `team_lead_state/restore_team_leads.ts`
  (from E1), `stop_delivery/team_lead_data_quote.ts`,
  `engineer_channels/web_page_state.ts`,
  `engineer_channels/web_page/page_view.js`,
  `engineer_channels/web_page/conversation_pane.js`,
  `engineer_channels/web_page/page_style.css`,
  `orchestrator_judgement/goal_instructions.md`, `DDD-VOCABULARY.md`.

Slice 12:

- Changed: `done_check/goal_input.ts`, `team_lead_oversight/oversight_host.ts`,
  `stop_delivery/team_lead_data_quote.ts`,
  `orchestrator_judgement/goal_instructions.md`.

Slice 13:

- New: `attention_notification/silent_stop.ts` and its test.
- Changed: `team_lead_oversight/oversight_host.ts`,
  `attention_notification/attention_item.ts` and `open_ask.ts` (from E2),
  `engineer_channels/web_page/digest_pane.js` (the label).

## Types & Signatures

### What exists

```ts
startOversightHost(options: OversightHostOptions): Promise<OversightHost>
quoteTeamLeadData(r: ChildReading): string
startTeamLeadTool(d: StartTeamLeadDeps)   // start(task: string, turn: StartTurn)
gitArgv(o: { vaultDir: string, names: string[], writable: string[], workDir: string, args: string[] }): string[]
openAttention(d: GateDecision, childId: string, deps: AttentionDeps): Promise<AttentionItem | null>
```

### Goal and check

```ts
// done_check/goal_input.ts (new), pure
export type Goal = {
  goal: string
  check?: string
}
export function goalOfInput(input: string): Goal | undefined
export function goalForStart(inputs: string[], leads: { childId: string, goal?: string, check?: string }[]): Goal | undefined
```

A goal input is a web or Telegram input whose body starts with `Goal:`. The body
follows the intro. The web page adds `about team lead <id>` to each message while
a row is selected (`web_page/chat_pane.js`), so that form counts too.

`Check:` counts only at the start of a line of a goal input. Two such lines, or an
empty one, fail the start with a stated reason. The task of the orchestrator and
the text of a team lead are never read for a check. An answer to an item starts
with `About attention item`, so it is no goal input, although it quotes model text.

`goalForStart` reads the user inputs of the conversation, oldest first:

1. The newest input is a stop of team lead X: take the goal of X.
2. The newest input is a goal input: take it.
3. Else take the newest goal input that no team lead holds yet.
4. Else there is no goal and no check.

A start with a check and no `--sandbox` throws. The tool result states the cause,
and no team lead starts.

### State

```ts
// added to TeamLeadState, with the names of the contract
goal?: string
check?: string
baseCommit?: string
checkResult?: CheckOutcome & { state: "running" | "met" | "not met", leafId: string, at: number }
silentReported?: string
```

Only the host writes the document, through `updateTeamLead`.

### The run

```ts
// done_check/check_sandbox.ts (new)
export function checkArgv(o: {
  nvmDir: string
  readOnly: string[]
  readWrite: string[]
  cwd: string
  inner: string[]
}): string[]

// done_check/done_check.ts (new)
export type CheckOutcome = {
  exitCode?: number
  commit?: string
  changed: string[]
  cause?: string
  output: string
}
export function snapshotBase(setting: CheckSetting, o: { workDir: string, repo: RepoRef }): Promise<string>
export function runDoneCheck(setting: CheckSetting, o: { workDir: string, mirror?: string, command: string }): Promise<CheckOutcome & { state: "met" | "not met" }>
```

`check_sandbox.sh` is a new script, not a mode of `team_lead_launch.sh`. It reads
no vault and no `.env`. It runs `env -i PATH="$PATH" bwrap ...`, so the first
process of the sandbox holds no host variable. `--clearenv` alone is not enough:
a local run with bubblewrap 0.9.0 showed the parent value in `/proc/1/environ`.
The script binds the system folders and the given folders only. It uses
`--unshare-pid`, `--die-with-parent`, and a memory `/tmp`. It sets `PATH`,
`HOME` (the copy), `CI=1`, and `LANG`. The network stays open.

The job folder is the parent of the work folder. `<jobDir>/check/` is not bound
in the team lead sandbox.

- **Base snapshot (repo job).** This runs in the `save` call of E1, before the
  first Pi starts. The host clones the repo from GitHub into
  `<jobDir>/check/base`. It uses `gitArgv` with the token. This is the one step with
  the token, and it runs no code of the job. It records `baseCommit`. The shared mirror is not used,
  because a team lead can write its refs and objects.
- **Step 1, copy.** The host empties `<jobDir>/check/copy`. A sandbox run reads
  the work folder and the mirror (read-only) and writes the copy. For a repo job
  it runs `git --no-optional-locks status --porcelain`, `rev-parse HEAD`, and
  `git archive HEAD | tar -x`. Other jobs get `cp -a`. The run has no token.
- **Step 2, run.** A second sandbox run reads the base and writes the copy. It
  runs `check_overlay.js`, and then the command with the nvm `node`. The command
  is one argument, never part of the script text.
- A work folder with changes that are not committed gives `not met`, with no run.
- The run ends after 10 minutes. The output keeps the newest 65,536 bytes. The
  host redacts it, and then keeps the last 4,000 characters.
- Exit 0 gives `met`. Every other end gives `not met` with a cause.

`check_overlay.js` selects the test and script files by path:

- Any folder named `test`, `tests`, `__tests__`, `spec`, `e2e`, `test_support`,
  or `scripts`.
- Files `*.test.*`, `*.spec.*`, `test_*.py`, `*_test.py`, `*_test.go`,
  `conftest.py`, `pytest.ini`, `tox.ini`, `Makefile`, `*.sh`, and the config
  files of vitest, jest, and playwright.
- The `scripts` field of each `package.json`. The other fields stay.

In the copy, those files become the files of the base. A file that the team lead
added there goes. A link on such a path becomes a real folder first. The script
prints the changed paths. It also lists a change to `pyproject.toml` or
`setup.cfg`, and does not replace it. The page flags a list that is not empty.

### Stop path

In the stop handler of `oversight_host.ts`, after `readStop`:

1. Save the stop (E1), and `checkResult: running` when the job has a check and
   the Reading says done.
2. Run the check. Save the result for this leaf. A result for the same leaf is
   not run again.
3. Admit the quoted child reading.

`restoreTeamLeads` reads a stop again when its saved `checkResult` is `running`,
also when the message id did not change. Without this, a host kill during a check
loses the stop.

### The quoted stop

`quoteTeamLeadData(r, host?: { goal?: string, doneCheck?: object })` adds rows
before `reading:`. Both are JSON on one line, then escaped:

```
engineerGoal: "<the goal text>"
doneCheck: {"state":"not met","exitCode":1,"changed":[],"output":"..."}
```

The text still starts with `<team-lead-data`. Nothing goes before that tag:
`secretNamesOfTurn` uses it to refuse names from a stop. The goal is redacted and
cut at 4,000 characters. Rows before `lastResponse:` come from the host. The goal
instructions say this. They also say that only `met` means that a job with a
check is met. With `not met`, the orchestrator steers, and does not report the
goal as met.

### Page

`StateTeamLead` gains, for a job with a check:

```ts
checkResult?: {
  state: "not run" | "running" | "met" | "not met"
  changed: string[]
  cause?: string
}
```

`met` shows only when the saved result is `met` for the leaf of the newest stop,
and the team lead is not `working`. Else the state is `not run` or `running`. The
row shows "Check: met", "Check: not met", "Check: running", or "Check: not run
yet", as in `mockups/team-lead.html`, with the flag "Test files changed". The status stays as
in E4: `done` means that the team lead says done.

### Silent stop

```ts
// attention_notification/silent_stop.ts (new)
export const SILENT_AFTER_MS = 1_800_000
export function silentLeads(leads: {
  childId: string
  status: TeamLeadStatusName
  since: number
  notMet: boolean
  stopKey: string
  reported?: string
}[], withOpenItem: Set<string>, now: number): string[]

// team_lead_oversight/oversight_host.ts, on OversightHost
reportSilentStops(): Promise<void>
```

A silent stop is a team lead idle for 30 minutes, not done, with no open item.
"Not done" covers `stopped`, `lost link`, and `unknown`. It also covers `done`
with a check that is not `met`. No item opens while a check runs, or for a team
lead with `closedAs` (E2).
`stopKey` is the leaf id of the newest stop, or `start`.

The host opens one item with `openAsk` of E2: kind `question`, source
`silent:<stopKey>`, and a new optional field `label: "Silent stop"` (interaction
design, P10). The item shows Answer and Dismiss. Then it sets `silentReported`. A closed item does not open again
for the same stop. When E2 opens a `process-exit` item, the host sets
`silentReported` too, so one end gives one item. A new stop closes an open silent
item with `closeItem` of E2, reason `overtaken`, by `host`.

The item text is built by code: the team lead, and the time since which it is
idle. A timer calls `reportSilentStops` each minute, with the host clock.

## Slice Decomposition

1. **Slice 11** is the done check. It reads goal and check from the engineer
   input. It adds the base snapshot, the sandbox, and the two steps. It adds the
   result, the restore rule, the stop row, and the page. It is the largest slice
   of the two epics. It needs E1 slices 2 and 4, and E4 slice 10.
2. **Slice 12** adds the goal row to each stop. It needs slice 11 for
   `goalForStart` and the saved goal.
3. **Slice 13** reports a silent stop. It needs E2 slices 4 and 5, E4 slice 10,
   and slice 11 for `notMet`.

## Test Plan

Test command: `cd priority-dev && npm test --workspace=priority-dev-durable-host`

| Slice | Test files | What they assert |
|---|---|---|
| 11 | `done_check/goal_input.test.ts` | Which inputs give a check, and which do not |
| 11 | `engineer_channels/telegram_item_answer.test.ts` | A forwarded message with a goal and a check gives no input |
| 11 | `done_check/check_sandbox.test.ts` | With real bubblewrap: no parent variable in the run or in `/proc/1/environ`, no vault, no `.env`, a time limit |
| 11 | `done_check/done_check.test.ts` | A real git repo: a changed test, an added `conftest.py`, a linked test folder, a changed `scripts` field, uncommitted changes |
| 11 | `team_lead_oversight/oversight_host_done_check.test.ts` | The row, the save order, one run for one leaf, a host kill during a run, no sandbox |
| 11 | `engineer_channels/web_page/page_view.test.ts` | The check line and the flag |
| 12 | `stop_delivery/team_lead_data_quote.test.ts`, `oversight_host_done_check.test.ts` | The goal row, forged rows, no grant from a stop, two jobs |
| 13 | `attention_notification/silent_stop.test.ts`, `oversight_host_silent_stop.test.ts` | Each exclusion, one item, a host restart, the overtaken close |

Tests with bubblewrap need Linux, `bwrap`, user namespaces, and `/proc`. They
fail, and do not skip, when `bwrap` is missing. The host kill test also needs
Linux. Run slice 11 on the team lead machine or in a Linux container. Slice 11
also needs one blind pass on the changed goal instructions, with its transcript
in the slice evidence. Slice 12 needs the same for the goal row.

## Risks & Open Questions

- **A team lead can still pass a check falsely.** The code under test is its own,
  and it runs in the test process. A job with no repo has no base copy, so the
  team lead wrote its tests too.
- **A goal that changes tests or scripts cannot pass.** The base copy replaces
  them. A repo that keeps product code under `scripts/` cannot check a change
  there. The engineer must confirm the list.
- **The network stays open**, so that the command can install packages. The clean
  copy has no `node_modules`. The command can reach local ports of the machine.
- **`/etc` is bound**, as in the team lead sandbox. A key in `/etc/environment`
  would be readable.
- **Tools outside nvm and the system folders are missing**, such as a `uv` in the
  home folder. The engineer can add it with `--sandbox-ro`. Each such path is
  also visible to the check.
- **Git runs team lead config.** `git status` and `git archive` can run a filter
  from the shared mirror. They run in the check sandbox with no token.
- **The done trigger is a model reading.** `readStop` takes `status` from
  `priority read` (`stop_delivery/child_reading.ts:105`). A missed done, or an
  abstain, runs no check. The row then stays "not run yet".
- **The orchestrator message is model text.** It can say met when the check did
  not pass. Only the page is bound by code.
- **A check holds back the stop** for up to 10 minutes.
- **A follow-up start after an answer** takes the newest goal that has no team
  lead (rule 3). An old goal that never started can then be taken.
- **A hung run is not silent.** A team lead that stays `working` gives no item.
- **A restart can open many silent items.** After a restart, each team lead that
  is not done shows `lost link`. Its idle time runs from its last stop.
- **E6 saves `goal` itself** for a team file, which has no `Goal:` input. It sets
  no check. A later start in that conversation can take an older goal (rule 3).
