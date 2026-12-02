# Epic Technical Solution Design: priority-dev-pi-extension/E5 — Priority core

Feature: priority-dev-pi-extension
Epic ID: E5

## Scope and Intent

E5 builds the priority core in `priority-dev/core/` and puts the Claude Code
plugin on it. The core holds the code that has no engine in it: the Reading
types, the plain names, the answer labels, the draft text, the card view, the
pure selection and mark changes, the reader queue, the pending record, and the
process runner. Pi and OMP (E6, E7) and the policy (E9) build on the same
core, so a card reads the same in every host.

Outcome: the Claude Code plugin behaves as it does today, and its card, draft,
queue, and pending record come from the core. The tests prove it.

In scope:

- Slice 10: `core/cards_generation`, `core/golden_readings`, the `core` workspace, and the plugin's
  card, draft, names, labels, and selection code on the core.
- Slice 11: `core/host_ports.ts`, `core/queue_reader`, `engine_ports.ts`, and the plugin's
  reader on the queue. The boundary records cover `priority-dev/core` and
  `priority-dev/hosts`.
- Slice 21: the plugin's one-command read through the core's `readWithOneCommand`,
  and the deletion of the two-command `ReadStop` and the three re-export files.

Out of scope: the Pi package (E6), the question hook of Pi and OMP (E7), the
policy (E9), `priority read` in the plugin (the plugin keeps its two
commands, `digest` then `interpret`), the held-question code of the plugin
(`ask.ts`, `hold.ts`, `question.tsx`), and any change of what a person sees in
the Claude Code pane.

### What "unchanged" means for the 25 plugin test files

The folder `hosts/claude-code/tests/` holds 25 files: 21 `*.test.ts(x)` files
and 4 helpers (`ask-fakes.ts`, `ask-tree.ts`, `fakes.ts`, `fixtures.ts`). E0
moves them with the plugin, and a move is the only edit E0 makes. Each file
imports from `../hooks/<name>`, `../types`, and `claude-code/testing`, and
those paths stay valid after E5. Therefore:

- No line of the 25 files changes. `git diff <slice base> -- priority-dev/hosts/claude-code/tests`
  lists only the added file `golden.test.ts`. A changed import line counts as
  a change, and E5 needs none.
- No test is removed, skipped, or weakened, so the test count equals the count
  at the end of E0.
- The only new plugin test file is `golden.test.ts`. It defines its own
  helpers, and it may call the 4 helper files without editing them.
- The paths `hooks/draft`, `hooks/labels`, and `hooks/names` keep exporting
  the same names, as re-exports of the core. This is why the tests need no edit.

Slices 10 and 11 keep this rule. Slice 21 breaks it on purpose: it deletes the
three re-export files, so the tests import from the core, and it moves each
stop to one `priority read` call. Risks item 11 lists what may change.

## Files Touched

Paths are from the repo root. The names follow `03-program-design.md`, section
"E5". Where this design differs from it, "Risks" lists the difference.

Slice 10:

| Path | Action |
|---|---|
| `priority-dev/package.json` | modify: `core` is a workspace (E1 creates the file) |
| `priority-dev/core/package.json`, `tsconfig.json` | new. No host engine in its dependencies. Script `test` |
| `priority-dev/core/cards_generation/reading.ts` | new, from `hosts/claude-code/types/index.d.ts` |
| `priority-dev/core/cards_generation/plain_names.ts` | new, from `hooks/names.ts` |
| `priority-dev/core/cards_generation/answer_labels.ts` | new, from `hooks/labels.ts` |
| `priority-dev/core/cards_generation/draft_text.ts` | new, from `hooks/draft.ts` |
| `priority-dev/core/cards_generation/act_state.ts` | new, the pure part of `hooks/act.ts` |
| `priority-dev/core/cards_generation/card_view.ts` | new, the data logic of `card.tsx`, `keys.tsx`, and `band.tsx` |
| `priority-dev/core/cards_generation/*.test.ts` | new, one test file for each module above |
| `priority-dev/core/golden_readings/*.json` | new, one file for each golden reading |
| `priority-dev/core/golden_readings/load_golden.ts` | new, reads every `*.json` of its folder |
| `priority-dev/hosts/claude-code/core` | new symlink to `../../core` |
| `priority-dev/hosts/claude-code/hooks/{draft,labels,names}.ts` | become re-exports of `../core/cards_generation/...` |
| `priority-dev/hosts/claude-code/hooks/{act,card,keys,band}.ts(x)` | modify: call the core |
| `priority-dev/hosts/claude-code/types/index.d.ts` | modify: re-export the Reading types, keep the `PluginState` entry |
| `priority-dev/hosts/claude-code/tests/golden.test.ts` | new |

Slice 11:

| Path | Action |
|---|---|
| `priority-dev/core/host_ports.ts` | new |
| `priority-dev/core/queue_reader/priority_process.ts` | new, from `hooks/cli.ts` |
| `priority-dev/core/queue_reader/pending_record.ts` | new, from `hooks/pending.ts` |
| `priority-dev/core/queue_reader/reader_queue.ts` | new, from `hooks/reader.ts` |
| `priority-dev/core/queue_reader/*.test.ts` | new, one test file for each module above |
| `priority-dev/hosts/claude-code/hooks/engine_ports.ts` | new |
| `priority-dev/hosts/claude-code/hooks/reader.ts` | modify: keeps the two-command `ReadStop` and the UI side; the queue comes from the core |
| `priority-dev/hosts/claude-code/hooks/{cli,pending}.ts` | delete |
| `priority-dev/hosts/claude-code/hooks/{register,act,ask,answers,band,card,pane}.ts(x)` | modify only where an import of a deleted or moved name changes |
| `priority-dev/hosts/claude-code/.claude-plugin/plugin.json` | modify: version bump |
| `docs/architecture/contexts/cobuilder-priority/boundary.yaml` | modify: modules for core and hosts, the edge host → core, no host engine in the core |
| `docs/architecture/contexts/priority-dev/boundary.yaml` | modify only if the path change of E0 needs it |

Slice 21:

| Path | Action |
|---|---|
| `priority-dev/hosts/claude-code/hooks/reader.ts` | modify: each stop runs the core's `readWithOneCommand`, which runs `priority read`; the two-command `ReadStop` goes |
| `priority-dev/hosts/claude-code/hooks/{draft,labels,names}.ts` | delete: the three one-line re-exports |
| `priority-dev/hosts/claude-code/tests/*.test.ts(x)` | modify: import lines from `../hooks/{draft,labels,names}` point at `../core/cards_generation/...`, and the process-call counts change from two commands to one (Risks 11) |
| `priority-dev/hosts/claude-code/.claude-plugin/plugin.json` | modify: version bump |

## Types & Signatures

Exact signatures are in `03-program-design.md`, "TypeScript core". This
section lists what E5 adds or fixes.

```ts
// cards_generation/reading.ts: the three new fields are optional
export type Host = 'claude-code' | 'pi' | 'omp'
export type Dialect = 'claude-code' | 'pi'
export type Reading = ExistingReading & { host?: Host; dialect?: Dialect; score_holds?: boolean }
// score_holds === false: the card shows the tag. Absent or true: no tag.

// cards_generation/act_state.ts: pure forms of the act.ts changes
export function actForReading(act: Act, newest: number): Act     // the old actFor reset rule
export function actAfter(act: Act, change: ActChange): Act
export function markAfter(mark: Mark | undefined, change: Partial<Mark>, at: string): Mark

// cards_generation/card_view.ts: as 03, plus the pieces the plugin draws today
export type CardView = {
  n: number; at: string; state: 'running' | 'done' | 'failed'
  head: { status: string; priority: string | null; needsYou: boolean; scoreTag: 'score unproven' | null; abstain: string | null }
  digest: { ran: string; result: string; openItems: string[] } | null
  steps: { i: number; no: number | null; kind: string; text: string; selected: boolean; sendable: boolean }[]
  draft: { text: string; steps: number[] } | null
  keys: { key: string; label: string; enabled: boolean }[]
}
export function cardView(r: Reading, act: Act, mark: Mark | undefined, live: boolean): CardView

// queue_reader/reader_queue.ts: the queue needs the switch and reports the saved reading
export type QueueEvent = { kind: 'running' | 'saved' | 'dropped' | 'skipped'; sessionId: string; reading?: Reading }
export type ReaderQueue = { enqueue(job: StopJob): Promise<void>; isBusy(): boolean; isQuestionBusy(): boolean }
export function createReaderQueue(d: {
  ports: Ports; settings: ReaderSettings; readStop: ReadStop
  isOn(): Promise<boolean>; onEvent(e: QueueEvent): void
}): ReaderQueue
```

Decisions:

- The queue saves the Reading in `readings:<sessionId>` with `n = list.length + 1`, then clears the pending record. It then raises `saved` with the stored Reading. The plugin's handler sets the status line, the toast, `takeAnswers`, the pane scroll, and the redraw tick, as `save()` does today.
- The reader switch stays an engine atom in the plugin. The queue reads it through `isOn()`.
- `awaiting` (`startWaiting`, `stopWaiting`, `isQuiet`, `isWaiting`) is pane state. It stays in the plugin's `reader.ts`.
- The store keys stay as they are: `readings:<id>`, `marks:<id>`, `pending:<id>:<at>`, `asked:<id>`, `digested:<id>`. A stored reading from an older version loads without a change.
- `clock(at)` (local hour and minute) stays in the plugin's `card.tsx`. The card view keeps `at` as the ISO string, so golden files do not depend on the time zone.
- `runPriority` keeps today's rules of `cli.ts`: a limit of 600 seconds, three attempts of timeout for `digest`, `LLM_API_KEY` from the settings key, and the two error messages (exit code with the last output line, and no JSON).

## Slice Decomposition

Slice 10: **Cards and drafts from the core.** Depends on E0 and on E1 (the
workspace file). Steps: create the `core` workspace; move `names`, `labels`,
`draft`, and the Reading types; add `act_state` and `card_view`; write the
golden readings and the core tests; add the symlink and the re-exports; make
`card.tsx`, `keys.tsx`, `band.tsx`, and `act.ts` call the core; add
`golden.test.ts`. The queue and the process runner stay in the plugin.

Slice 11: **Reader queue from the core.** Depends on slice 10. Steps: add
`host_ports.ts`; move `cli.ts`, `pending.ts`, and the queue part of `reader.ts`
into `core/queue_reader`; add `engine_ports.ts`; make `reader.ts` a thin layer that
supplies the two-command `ReadStop`, the switch, and the event handler; write
the boundary records. Each slice ends with the plugin tests passing unchanged.

Slice 21: **The Claude Code plugin reads with one command.** Depends on slice 11.
Steps: put the core's `readWithOneCommand` behind the plugin's stop, delete the
two-command `ReadStop` from `reader.ts`, delete the three re-export files,
point the test imports at `../core/cards_generation/...`, and update the fake
`ProcessPort` counts from two calls to one. The pane shows the same card and
draft, and the Reading now carries `host`, `dialect`, and `score_holds`.

## Test Plan

Core tests run with `cd priority-dev && npm test --workspaces`. Plugin tests
run with `claude plugin test priority-dev/hosts/claude-code`. No test calls a
model or the real `uv`. A test uses fake ports.

Slice 10:

- `core/cards_generation/draft_text.test.ts`, `plain_names.test.ts`, `answer_labels.test.ts`: the cases of the plugin's `draft.test.ts`, `names.test.ts`, and `labels.test.ts`, as core tests. The old files stay and pass.
- `core/cards_generation/act_state.test.ts`: a pick on a single-choice question keeps one pick; a pick selects its step; a newer reading resets the selection and keeps `summaryClosed` and `open`; `markAfter` keeps the old fields and sets `at`.
- `core/cards_generation/card_view.test.ts`: one test over `core/golden_readings/*.json`. For each file, `cardView(reading, selection, mark, live)` equals `expected.card`, and `draftOf` equals `expected.draft`. A file added to the folder adds a case with no test edit.
- Golden set, one file each: `turn-end` (a reply, a `continue_until`, and a decide step with a pick), `question-stop`, `abstain`, `notify-only`, `failed`, `score-unproven` (`score_holds: false`), `no-digest`. Expected values are written by hand, and the draft strings are the ones that `contracts.md` "What each step kind gives" and `tests/draft.test.ts` already pin. No script generates them.
- `hosts/claude-code/tests/golden.test.ts`: reads every golden file, draws the card through the plugin's `card()` with the ui fake of the existing helpers, and asserts that the status text, the priority name, the `needs you` mark, the `score unproven` tag, each step head and number, the open items, and the draft text equal the expected card. It asserts values, not the layout.
- The 25 existing files pass with no edit.

Slice 11:

- `core/queue_reader/reader_queue.test.ts`: with a fake `readStop` that records its start and end, one reading runs at a time; three stops enqueued while one runs give two readings (the first and the newest) and one `dropped` with its pending record cleared; a switch that reads off skips the stop with `skipped` and clears its pending record; a failed read saves a failed Reading and the next stop still runs; the status events come in order `running`, `saved`.
- `core/queue_reader/pending_record.test.ts`: the pending record exists before `readStop` starts; it is gone after the save; a store that rejects `set` or `delete` does not stop the reading; `lostReadings` returns a failed Reading for each pending stop of this session and none for another session; with the switch off it clears the records and returns none.
- `core/queue_reader/priority_process.test.ts`: the argv is `uv run priority <args>`; `cwd` is `priority_dev_dir`; `digest` gets three timeouts and the limit is 600 seconds; the key goes in `LLM_API_KEY` only when set; an exit code other than 0 and a non-JSON output each throw an error that names the command.
- A test that `core/queue_reader` reads no global clock, process, or file: the fake ports are the only way in (a grep check, see the rubric).
- The plugin's `reader.test.ts`, `reload.test.ts`, `running.test.ts`, `ask*.test.ts` pass with no edit.
- Installed copy: copy the plugin with links followed (`cp -RL`) to a temporary folder, and run `claude plugin test` there. The copy holds no link, and the tests pass.
- Boundary: `uv run shared/boundary_check.py --paths <every new file>` prints no `uncovered:` line.

Slice 21:

- `hosts/claude-code/tests/reader.test.ts`: one `priority read` call per stop, with the session file, and no `digest` or `interpret` argv. The fake `ProcessPort` logs the argv.
- The 25 files keep every assertion of what the pane draws: the card text, the `needs you` mark, the draft, and the `score unproven` tag. Only the import lines and the process-call expectations change.
- `hosts/claude-code/tests/golden.test.ts` loses its test that `hooks/{draft,labels,names}` re-export the core (those files are deleted) and gains one test per done turn-end golden: a stubbed `priority read` prints the golden, the plugin makes one `read` call, and the stored Reading carries `host`, `dialect`, and `score_holds` with the same card and draft (decided in slice 21).
- `claude plugin test priority-dev/hosts/claude-code` passes. The count is 181: the 174 of slice 11, plus 3 reader tests and 5 golden tests, minus the removed re-export test.

## Risks & Open Questions

1. **The `core` symlink in the install cache.** Resolved in slice 10 (2026-11-30): `claude plugin test` does not follow a symlink that leaves the plugin folder, and plugin tests and hooks may not import `node:fs` or a `.json` file. Decision: `priority-dev/core/` stays the source. Each host holds a committed vendored copy (`hosts/claude-code/core/`, later `hosts/pi/core/`), written by one sync command. A core test fails when a copy differs from `priority-dev/core/` in its file list or bytes. Golden readings are `core/golden_readings/<name>.ts` modules, loaded by a static-import `load_golden.ts`. No symlink is committed.
2. **The three new Reading fields are optional.** `03-program-design.md` makes them required. The plugin builds its own Readings with two commands and stores older ones, so none of them has `score_holds`. A required field would force a made-up value. `score_holds === false` shows the tag, and an absent value shows none. The Pi package (E6) always sets them.
3. **The queue needs two more things than `03` lists:** `isOn()` (the switch stays an atom) and the saved Reading in the event (the status line, the toast, and `takeAnswers` need its number). `isQuestionBusy()` stays for the pane header.
4. **The plugin shows the `score unproven` tag** when a Reading has `score_holds: false`. No plugin Reading has the field today, so no current card changes. The golden test needs the tag in both hosts.
5. **`clock(at)` uses local time.** Golden files compare `at` as text, and the plugin test does not compare the clock text.
6. **The boundary record has one `path` field.** `boundary_check.py` covers a file when it sits under that path. `02-architecture.md` says one record covers `priority-dev/core` and `priority-dev/hosts`. A single `path` cannot name both folders without a wider path or a second record. GREEN picks one, writes the reason in the record, and the check must show no uncovered file. Recommended: `cobuilder-priority` takes `path: priority-dev/hosts`, and a new record `priority-core` takes `path: priority-dev/core`. This needs the engineer's decision if the glossary or ADR-0053 `maps_to` must change.
7. **`priority-dev/boundary.yaml` does not exist.** The record of the `priority-dev` context is `docs/architecture/contexts/priority-dev/boundary.yaml`. Both records use that folder.
8. **The workspace file comes from E1.** If slice 10 starts before `priority-dev/package.json` lists `core`, GREEN adds the entry.
9. **The test runner of `core`** is the runner that E1 chose in `priority-dev/package.json`. E5 adds no second runner.
10. **A size limit.** `reader.ts` is 199 lines today. After the move, each plugin and core file stays near 200 lines or fewer. `card_view.ts` may need two files if it grows.
11. **Slice 21 changes the plugin tests on purpose.** This is the one slice in E5 where the 25 test files change. What may change: the import lines of `hooks/draft`, `hooks/labels`, and `hooks/names` become `../core/cards_generation/...` imports; the fake `ProcessPort` expectations drop from a `digest` call and an `interpret` call to one `priority read` call with the session file; a test that named the two-command argv names the one-command argv. What may not change: any assertion of what a person sees, so the card text, the mark, the draft, and the tag assertions stay. No test is skipped. One test is removed on purpose: the golden test that the three deleted re-export files point at the core.
