# Epic Technical Solution Design: E6 — Pi reader

Feature: priority-dev-pi-extension
Epic ID: E6

Slices 12, 13, and 14. This design follows `03-program-design.md` (E6 file
table, "Pi package" signatures, call stacks), `02-architecture.md`,
`interaction-design.md` (cited as IxD), `ui-spec.jsonc` (cited by component
name), and `contracts.md` ("Host events", "The `priority_read` tool",
"Install contract (Pi package)").

## Scope and Intent

**Outcome.** In Pi and in OMP, the engineer types `/priority-on`. Each turn
end then gives one reading card in a pane at the right, with the same text
as Claude Code. The engineer selects steps, reads the draft, and sends it
with `s`. A coding agent can also call `priority_read` and get one Reading
as data, with no pane.

**One package for two hosts.** `priority-dev/hosts/pi` loads in Pi
(`pi install`) and in OMP (`omp plugin link`). The card text, draft text,
plain names, queue, and pending record come from `priority-dev/core` (E5).
The package draws, reads keys, and talks to the host. It never builds a
step name or a draft line (IxD 1.1, principle 1).

**Host facts depend on probe E1.** Slice 4 writes
`priority-dev/probes/host-probe/probe-record.md`. These E6 facts are
predictions until that record confirms them. The table says what changes if
a fact differs.

| Fact (contracts.md "Host events") | Used by | If the record says otherwise |
|---|---|---|
| Pi fires `agent_settled` once per turn, OMP fires `session_stop` (main session only) | `stop_reading.ts` | More than one event per turn: the dedupe key (session id plus leaf id) already covers it, and a test pins the count the record shows. Another event name: change the one `pi.on` name in `index.ts` and its fake event |
| `ctx.ui.custom(component, { overlay: true, overlayOptions: { anchor: "right-center", nonCapturing: true } })` draws and takes focus | `reader_pane.ts` | The overlay does not draw in a host: that host runs the widget pane of IxD 7.3 (`ctx.ui.setWidget` plus `ctx.ui.select`). Slice 12 and slice 13 then test the fallback for that host, and the live capture shows it |
| `registerShortcut('alt+p')` is free | `index.ts` | The record names a key that the host keeps: the shortcut changes to the free key and the test name changes with it. `/priority-pane` always works |
| `pi.appendEntry` and `ctx.sessionManager.getBranch()` | `session_marks.ts` | Entries do not follow the branch, or branch summaries drop them: slice 13 shows it in its reload test and the design changes the entry type |
| `pi.sendUserMessage(text)` and `ctx.ui.setEditorText(text)` | `send_draft.ts` | OMP awaits `sendUserMessage` and Pi does not: the adapter awaits in both, which is harmless |
| OMP first line of a session file | Python `host_name` (E2), `Reading.host` | `host` stays `pi` in Python, and `reader_status.ts` sets `omp` from the host detection that the record names |

If a fact differs and no row covers it, the GREEN agent stops, writes the
difference in `docs/plans/priority-dev-pi-extension/evidence-live/E6-host-differences.md`,
and reports it to the main agent. The slice does not guess.

**Boundary.** The package imports `core` (the vendored copy `hosts/pi/core`, epic-E5 Risk 1) and
the host API, and nothing from `src/priority` (ADR-0045). It runs
`uv run priority read` as a process through the process port.

**Out of the epic.** Questions (E7), the planned orchestrator (E8 to E10),
and the Python side of `priority read` (E3), which this epic only calls.

## Files Touched

All paths are new, under `priority-dev/hosts/pi/` unless stated. The names
come from `03-program-design.md`. No file name here is new to that table
except as marked.

| Path | Slice | Job |
|---|---|---|
| `package.json` | 12 | `"pi": { "extensions": ["./index.ts"] }`, `peerDependencies` `"*"`, script `test` |
| `core` (committed copy of `priority-dev/core`, written by the sync command; the sync test covers it) | 12 | The shared core |
| `index.ts` | 12, 13, 14, 24, 25 | The entry. Registers the commands, the shortcut, the event handlers, and the tool. Slice 24: `/priority-on` and `/priority-pane` call `open(c, false)`; the shortcut keeps `open(c, true)`. Slice 25: the OMP widget and card modal pass their border hint |
| `engine_ports.ts` | 12 | `ProcessPort` over `pi.exec`, `ClockPort` over timers, `StorePort` over a map that `session_marks.ts` mirrors into entries |
| `reader_settings.ts` | 12, 14 | Reads `~/.config/cobuilder-priority/settings.json` |
| `stop_reading.ts` | 12 | The stop handler and the reader switch |
| `reader_pane.ts` | 12, 13, 24, 25 | The pane component, the overlay open call, and the widget fallback. Slice 24: `esc`, `PgUp`, and `PgDn` through `key_input.ts`, and a release never acts. Slice 25: `handleMouse`, the `focused` property, and the bottom-border hint |
| `reader_status.ts` | 12, 13 | Status line (12). Notify band and toast (13) |
| `session_marks.ts` | 12 (save), 13 (marks, restore) | `priority.reading` and `priority.mark` entries |
| `send_draft.ts` | 13 | Send and Edit |
| `priority_read_tool.ts` | 14 | The tool |
| `tests/fake_pi.ts` | 12 | A fake `pi` and `ctx`: records every call, fires events, holds fake entries |
| `tests/{stop_reading,reader_pane}.test.ts` | 12 | |
| `tests/{send_draft,session_marks}.test.ts` | 13 | `tests/reader_pane.test.ts` and `tests/reader_status.test.ts` also gain cases |
| `tests/priority_read_tool.test.ts` | 14 | |
| `tests/golden.test.ts` | 12 | Reads every file of `core/golden_readings` and checks the pane lines (the 03 table lists it) |
| `priority-dev/tests/reading/test_priority_read_fixture.py` | 14 | The Python half of the cross-check |
| `priority-dev/fixtures/made-up/pi/priority-read-call.jsonl` | 14 | A made-up Pi session that holds a `priority_read` call and its result. Slice 6 owns the folder, and this file is one new fixture |
| `priority-dev/package.json` | 12 | Already holds the workspace entry from slice 3. Slice 12 only adds `hosts/pi` if it is missing |
| `docs/architecture/contexts/cobuilder-priority/boundary.yaml` | 12 | Adds the `pi` modules (03 lists it under E6) |
| `key_input.ts` (new, slice 24) | 24 | Reads one key from the raw input in every encoding the host sends, and says whether it is a press, a repeat, or a release |
| `tests/key_input.test.ts`, `tests/pane_focus.test.ts` (new, slice 24) | 24 | |
| `tests/pane_mouse.test.ts` (new, slice 25) | 25 | The click, the `focused` property, and the border hint |
| earlier `tests/*.test.ts` that pin the exact last pane line | 25 | Only an expected bottom border line changes, to the line with the hint |
| `tests/fake_pi.ts` (slice 12 helper) | 25 | The fake overlay handle models Pi: `isFocused()` can report a focus that the host moved away, and `unfocus()` and `hide()` set `component.focused = false`, as pi-tui does. Added after the slice 25 live check found Pi's overlay focus restore (below) |
| `reader_actions.ts` (slice 13), `question_hold.ts` (slice 15) | 25 | Mark the pane's own dialog (`n`, `o`) as open around `ctx.ui.input`, so the lost-focus `unfocus()` does not fire for it |
| `dialog_guard.ts` (new), `tests/pane_dialog_focus.test.ts` (new) | 25 | The one counter that marks the pane's own dialog as open, and its tests |
| `hosts/pi/README.md`, `priority-dev/README.md` | 25 | The key table and the Use steps name the click and the border hint |
| `pane_keys.ts` (slice 13) | 24 | The arrow keys of the reading card read through `key_input.ts` |
| `question_keys.ts` (slice 15, E7) | 24 | The arrow keys of the question card read through `key_input.ts`. The held question still opens focused |
| `tests/{index,omp_surface,pane_keys,reader_off,question_hold}.test.ts` (earlier slices) | 24 | Only the assertions that expect `/priority-on` or `/priority-pane` to focus the pane change, as the amended IxD rows say, and a step that pressed `esc` to leave that focus goes |
| `priority-dev/README.md`, `hosts/pi/README.md` | 24 | Say that `/priority-on` leaves the focus in the editor |
| `docs/plans/priority-dev-pi-extension/evidence-live/` | 12, 13, 14, 24, 25 | The live captures. Each slice names its files |

**Slice 25 live finding.** pi-tui keeps an overlay focus restore for an
overlay that had the focus. After a click in the editor, the next key gave the
focus back to the pane. When Pi sets `focused = false` and the change did not
come from the pane's own unfocus or hide path, the pane calls the overlay
handle's `unfocus()` once, in a microtask, and only if `isFocused()` is false.
Pi then clears the restore and leaves the focus in the editor.

The first form of that fix broke the pane's own dialogs: `n` and `o` open
`ctx.ui.input`, Pi moves the focus to the dialog and sets `focused = false`,
and the deferred `unfocus()` cleared the restore. When the dialog closed, the
focus went to the editor, so the next `r`, or `s` on a held question, landed
in the prompt (found by review, reproduced in Pi 1.8.0 on 2026-12-07). The
pane now marks its own dialog as open around each `ctx.ui.input` it calls
while it has the focus, and skips the deferred `unfocus()` while the mark is
set. Pi's restore then gives the focus back to the pane when the dialog
closes.

`session_marks.ts` appears in 12 because the queue saves a reading through
the store port. Slice 12 writes `saveReading`. Slice 13 adds `saveMark` and
the restore.

## Types & Signatures

The host API names are predictions from ADR-0053 (03, "Least confident
decisions", item 10). The probe record confirms them.

```ts
// reader_settings.ts
export type SettingsResult = { ok: true; settings: ReaderSettings } | { ok: false; error: string }
export function readSettings(file?: string): Promise<SettingsResult>   // file defaults to ~/.config/cobuilder-priority/settings.json
// An empty priority_dev_dir or program gives ok:false with the message of IxD 3.1 "Settings missing".

// engine_ports.ts
export function enginePorts(pi: ExtensionAPI, cwd: () => string): Ports

// stop_reading.ts
export type ReaderSwitch = { isOn(): boolean; set(on: boolean): void }
export type StopReader = { onStop(ctx: ExtensionContext, event?: { aborted?: boolean; subagent?: boolean }): Promise<void> }
export function createStopReader(d: {
  pi: ExtensionAPI; ports: Ports; queue: ReaderQueue; switch: ReaderSwitch; seen: Set<string>
}): StopReader
// dedupe key: `${sessionId}:${leafId}`. Switch off: return before the key, the queue, and the store.

// session_marks.ts
export function saveReading(pi: ExtensionAPI, r: Reading): void          // pi.appendEntry('priority.reading', r)
export function saveMark(pi: ExtensionAPI, sessionId: string, n: number, m: Mark): void   // pi.appendEntry('priority.mark', { sessionId, n, mark: m })
export function restore(ctx: ExtensionContext): { readings: Reading[]; marks: Record<number, Mark> }   // from ctx.sessionManager.getBranch()

// reader_pane.ts
export type PaneModel = {
  on: boolean; readings: Reading[]; marks: Record<number, Mark>; act: Act
  running: boolean; stale: boolean; nextN: number; held: HeldQuestion | null; frame: number
}
export type PaneState = { focusedRow: number; scrollOffset: number; focused: boolean; visible: boolean }   // ui-spec stateManagement.paneState
export type PaneActions = {
  toggleStep(i: number): void; pick(key: string, label: string, multi: boolean): void
  send(): Promise<void>; edit(): Promise<void>; mark(verdict: 'right' | 'wrong'): void
  note(): Promise<void>; other(key: string): Promise<void>; toggleSummary(): void; open(n: number | null): void
  unfocus(): void; hide(): void
}
export type PaneComponent = {
  render(width: number): string[]
  handleInput(data: string): void
  invalidate(): void
  visible(): boolean
  capturesViewportInput: true
}
export function paneLines(model: PaneModel, state: PaneState, width: number): string[]    // pure; the tests call it
export function createReaderPane(d: { model(): PaneModel; actions: PaneActions; columns(): number }): { component: PaneComponent; state: PaneState }
export function openPane(ctx: ExtensionContext, pane: ReturnType<typeof createReaderPane>, focus: boolean): Promise<OverlayHandle | null>
//   ctx.ui.custom(component, { overlay: true, overlayOptions: { anchor: 'right-center', nonCapturing: true, width, maxHeight: '100%', margin: 1 } })
//   null handle (RPC mode, too narrow) -> the fallback surface
export function showFallback(ctx: ExtensionContext, model: PaneModel): Promise<void>      // notify band summary plus ctx.ui.select menu

// reader_status.ts
export function statusText(event: QueueEvent, r: Reading | undefined): string | undefined   // text through core plain names
export function applyReading(ctx: ExtensionContext, r: Reading, paneOpen: boolean): void  // status line, notify band, toast
export function clearOnPrompt(ctx: ExtensionContext): void

// send_draft.ts
export function sendDraft(pi: ExtensionAPI, ctx: ExtensionContext, reading: Reading, act: Act, mark: Mark | undefined): Promise<{ mark: Mark; act: Act } | { notice: string }>
export function editDraft(ctx: ExtensionContext, reading: Reading, act: Act): { act: Act } | { notice: string }

// priority_read_tool.ts
export const PRIORITY_READ_TOOL = 'priority_read'
export type PriorityReadParams = { session_file?: string; open_question?: Question[] }
export type PriorityReadResult = { content: [{ type: 'text'; text: string }]; details: Reading }
export function createPriorityReadTool(d: { ports: Ports; getSettings(): Promise<SettingsResult>; sessionFile(): string | undefined; writeQuestionFile(q: Question[]): Promise<string> }): {
  name: typeof PRIORITY_READ_TOOL; description: string; parameters: unknown
  execute(toolCallId: string, params: PriorityReadParams, signal?: AbortSignal): Promise<PriorityReadResult>
}
```

**Key map of the pane (IxD 8.1).** Focused pane: `↑`/`↓` move the focused
row over selectable rows. `space` and `enter` toggle a step or pick an
option. `1`–`9` toggle step numbers. `s`, `e`, `r`, `w`, `m`, `n`, `o`, `h`
act. `PgUp` and `PgDn` scroll the body. `esc` unfocuses. Slice 12 owns
`esc`, `PgUp`, `PgDn`, and `alt+p`. Slice 13 owns the rest.

**Slice 12 reading flow.**

```
pi.on('agent_settled' | 'session_stop') -> stopReader.onStop(ctx)
  switch off -> return
  key = sessionId:leafId ; seen -> return
  queue.enqueue(StopJob)        // core; calls `priority read`
queue event running -> status line + pane header indicator (clock.every(FRAME_MS)) + stale row
queue event saved   -> saveReading(pi, r) ; statusText(...) ; pane redraw (focus does not move)
queue event failed  -> failed card (core builds it) ; status `#n failed`
```

**Reload.** Slice 13 calls `restore(ctx)` at `session_start` (and OMP
`session_branch` and `session_tree`), then runs the core's `lostReadings`
so a reading that a reload cut off saves as failed (IxD 5.1 edge case).

## Slice Decomposition

| Slice | Name | Depends on | Ends with |
|---|---|---|---|
| 12 | A stop gives a card in the pane | slice 4 record, slices 7 (`priority read`), 10 and 11 (core cards, queue), 6 | Install in both hosts. `/priority-on`. A turn end gives one reading, once, as a card in the pane. Status line running and done. `alt+p` focuses. Off: nothing runs |
| 13 | Send the chosen steps | slice 12 | Select, draft, `s`, `e`. Marks (`sent`, verdict, note). Reload keeps readings and marks on the branch. Notify band. Toast |
| 14 | The `priority_read` tool | slice 12 (settings, ports), slice 6 (`from_pi` drops the call), slice 7 | Tool returns `details: Reading`, and `content` gives the model a headline and the same Reading as JSON (engineer decision 2026-12-03, after the live test: the host sends only `content` to the model, and an orchestrator must see the steps). No pane, current session by default. The next brief leaves the call out |
| 24 | The editor keeps the keyboard | slices 12, 13, 15 | `/priority-on` and `/priority-pane` leave the focus in the editor. Only `alt+p` (`alt+shift+r` in OMP) and a held question move it. `esc` works in the kitty and modifyOtherKeys encodings, and a release or repeat of `esc` does nothing. Added 2026-12-04 after a field bug (below) |
| 25 | A click focuses the pane, and the border names the move | slice 24 | In Pi, a left mouse press on the pane focuses it, and the pane follows each focus change through the `focused` property. The bottom border shows the one move that applies now, in Pi and in OMP. Added 2026-12-04 at the engineer's request |

Order is 12, 13, 14. Slice 14 needs only the settings and the ports of 12,
so it does not wait on 13. Slice 24 comes after E7, because it also covers
the question card of slice 15.

**Slice 12 detail.**

- Install check: `pi install ./priority-dev/hosts/pi` and
  `omp plugin link ./priority-dev/hosts/pi`, each from a clean directory
  (03, decision 4). `hosts/pi/core` is a real-file copy, as for Claude Code
  (epic-E5 Risk 1), so the install needs no symlink. The slice records both
  installs in `evidence-live/slice-12-install.txt`.
- The pane draws the whole live card from `cardView` (IxD 6.1 layout):
  `PaneHeader`, `KeyRow`, `StaleRow`, `AgentSummary`, `ReadingTitleRow` with
  `ScoreUnprovenTag`, `StepRow`, `OpenItems`, `DraftBlock` (nothing chosen:
  `Provide your response`, dim), `HistoryRow`, `NoteRow`, and `EmptyHint`
  for the off and empty states of IxD 3.1. Selection keys do nothing yet.
  They arrive in slice 13.
- A failed reading draws the failed card, a missing settings file gives the
  "Settings missing" card, and an abstain draws `abstain · <plain reason>`
  (IxD 3.1).
- Fallback: with no overlay handle, the notify band shows the summary line of
  the newest reading and `/priority-pane` opens the read-only menu. Actions
  arrive in slice 13.

**Slice 13 detail.**

- `s`: `pi.sendUserMessage(draft.text)`, clear the selection, record `sent`
  on the mark, go stale. No steps selected: notice `Nothing to send yet`.
  Stale: nothing happens. `e`: `ctx.ui.setEditorText`, unfocus the pane. No
  editor: notice `The prompt box is not available`.
- `r`, `w`, `n`, `o`, `m`, `h`, and the History open with `enter` (IxD 4.1).
  `n` and `o` open `ctx.ui.input`. Cancel writes nothing.
- `input` event (prompt submitted): the pane turns stale, the status line and
  notify lines clear (IxD 3.2 status line, notify band).
- Notify band: at most 3 lines, then `+<k> more in the pane`. With the pane
  closed, the summary line shows too. Toast: one `ctx.ui.notify(..., 'warning')`
  for each reading that is done, not abstained, and `needs_human`.
- The fallback gains `Send`, `Edit`, `Right`, `Wrong`, `Note`, and the decide
  question dialogs (IxD 7.3).

**Slice 14 detail.**

- `execute()` reads the settings, picks the file
  (`params.session_file ?? ctx.sessionManager.getSessionFile()`), writes the
  question file when `open_question` is present, and runs
  `uv run priority read`. It returns a one-line summary in `content` and the
  Reading in `details`. It uses the process port directly. It never touches the
  queue, the store, the status line, or the pane.
- The tool works with the reader switch off (contracts.md: "The reader
  switch gates only the host hooks").
- Cross-check with Python: the fixture
  `fixtures/made-up/pi/priority-read-call.jsonl` holds a `toolCall` and a
  `toolResult` with `toolName` equal to `PRIORITY_READ_TOOL`. The TypeScript
  test reads that file and checks that the name matches the constant. The
  Python test (`tests/reading/test_priority_read_fixture.py`) builds the brief
  from that file and checks that neither the call nor the result reaches the
  brief. Both halves read the same file, so a rename on one side fails the
  other.

**Slice 24 detail.** A field report on 2026-12-04: after `/priority-on`
in Pi in Ghostty, the person could not type into the editor, and `esc`
did not help. Two causes:

- `/priority-on` opened the pane focused, as IxD row "Pane on
  `/priority-on`" said. The engineer decided that the editor keeps the
  focus. The IxD rows are amended.
- `reader_pane.ts` matched `esc` as `data === '\x1b'`. Pi negotiates the
  kitty keyboard protocol (pi-tui `DESIRED_KITTY_KEYBOARD_PROTOCOL_FLAGS =
  7`: disambiguate, event types, alternate keys). In such a terminal `esc`
  arrives as `\x1b[27u`, so the pane kept the focus. A tmux live run sends
  the legacy byte, so the slice 12 to 16 captures did not show it.

The fix:

- `key_input.ts` reads one key, with no import of pi-tui (ADR-0053: the
  pane imports no pi-tui, because OMP ships its own TUI). It accepts the
  legacy, kitty CSI u, and modifyOtherKeys (`\x1b[27;<mod>;<code>~`) forms
  for `esc`, `↑`, `↓`, `PgUp`, `PgDn`, `enter`, and `space`. It reports the
  kitty event type: none or `:1` is a press, `:2` a repeat, `:3` a release.
- The pane acts on `esc` only for a press. It ignores a release or a repeat
  of `esc`, so one press never unfocuses and then hides. Arrows and page
  keys act on a press or a repeat, and never on a release. Pi already drops
  releases before `handleInput` (pi-tui `tui.js`, `isKeyRelease` unless
  `wantsKeyRelease`). OMP has its own TUI, so the pane checks the event type
  itself.
- `/priority-on` and `/priority-pane` open the overlay without a focus call.
  `alt+p` (`alt+shift+r` in OMP) focuses it. A held question still focuses
  the question card (E7 risk 8). In OMP the card is a modal on demand, so
  `/priority-pane` and the shortcut open it as before, and `esc` closes it
  in every encoding.

**Slice 25 detail.** The engineer asked for two more aids on 2026-12-04:
focus by mouse, and the focus keys in the bottom border.

- Pi 1.8.0 runs in `--tui-mode fullscreen` by default. That mode turns on
  mouse tracking (SGR, `\x1b[?1006h`) and sends each event to the overlay
  under it (pi-tui `tui.js` `dispatchMouseToOverlay`; non-capturing overlays
  are hit too). The component's `handleMouse(event)` returns a plain object.
  `{ focus: true }` moves the keyboard focus to the component. The event has
  `type` (`press`, `click`, `release`, `drag`, `move`, `wheel`) and `button`
  (`left`, `middle`, `right`, `none`). No pi-tui import is needed, so
  ADR-0053 holds.
- The pane focuses on a left press and returns nothing for every other event,
  so a wheel still scrolls the chat and a right click keeps its host
  behaviour. The press picks no row: a click on a row does not act yet.
- Pi sets `component.focused` on every focus change (pi-tui `setFocusInternal`,
  `isFocusable` is `"focused" in component`). The pane exposes `focused` as a
  getter and a setter over `PaneState.focused`, so a click into the editor, a
  shortcut, or `esc` leaves one source of truth, and the border colour and
  the hint follow it.
- The bottom border carries the hint of the surface, as the IxD settings row
  "Focus hint in the bottom border" says. `paneLines` takes the hint from its
  caller. The Pi overlay passes the focused or the unfocused hint. A held
  question card passes the focused hint while it has the focus. The OMP widget
  passes `alt+shift+r: open card`, and the OMP card modal passes `esc: close`.
  The hint is cut to fit the width, like the header.
- In `--tui-mode regular` Pi turns on no mouse tracking, so a click does
  nothing. `alt+p` still works, and the hint still names it first.

## Test Plan

Rules from `03-program-design.md` hold: no test reaches a live model, no
test asserts prose wording, the golden files are the source of expected
text. Run `cd priority-dev && npm test --workspace hosts/pi`. Slice 14 adds
`uv run --project priority-dev pytest priority-dev/tests -q`.

| Slice | File | Assertions (value, count, call order, field) |
|---|---|---|
| 12 | `tests/stop_reading.test.ts` | Switch off: zero process calls, zero store writes, no status call. Switch on: one process call with argv beginning `read`. Two events with one key (`agent_settled` and `session_stop`, or two `agent_settled`) give one process call. A `session_stop` flagged as a subagent gives none. A second key gives a second reading. An aborted turn gives none |
| 12 | `tests/reader_pane.test.ts` | For each golden file, `paneLines(model, state, 60)` holds the rows of its `expected.cardView` in order. Every line is at most 60 columns. Off state, empty state, running state (indicator frame advances once each `FRAME_MS` with a fake clock), stale state (stale row, dim flags), failed card, abstain card, `score unproven` tag only when `score_holds` is false, and the settings-missing card. `alt+p` handler calls the overlay handle's `focus()`. `esc` unfocuses. First `esc` unfocuses and second hides. `PgDn` moves `scrollOffset`, and the fixed top stays |
| 12 | `tests/reader_status.test.ts` | Running event sets the status key `priority-reader`. A saved reading sets `#<n>` done text, with `needs you` when `needs_human`. A failed one sets `failed` text. No toast or notify band yet |
| 12 | `tests/golden.test.ts` | Every file in `core/golden_readings` renders without throwing at widths 36, 60, and 100 |
| 12 | fallback case in `reader_pane.test.ts` | A fake `ctx.ui.custom` returning no handle: the notify band holds the summary line, and `/priority-pane` calls `ctx.ui.select` once |
| 13 | `tests/send_draft.test.ts` | Selected steps and `s`: `sendUserMessage` called once with the golden draft text. Selection cleared, mark holds `sent` with `how`, `steps`, `text`, `at`. No steps: notice and zero calls. Stale: zero calls. `e`: `setEditorText` called once with the draft, `sendUserMessage` zero calls, pane unfocused. No editor: notice and nothing else |
| 13 | `tests/session_marks.test.ts` | `saveReading` and `saveMark` call `appendEntry` with the types `priority.reading` and `priority.mark`. A fake `getBranch()` with entries gives back the same readings and marks. An entry on another branch does not appear. After a fake `session_start`, `lostReadings` gives a failed reading for a pending record |
| 13 | `tests/reader_pane.test.ts` (added cases) | Digit, `space`, `enter`, and arrow keys toggle steps. A decide step takes `o` and calls `ctx.ui.input` once. `r` and `w` set the verdict. `n` opens the input dialog. A cancelled dialog changes nothing. `m` toggles the summary. `h` then `enter` opens an older card with no draft block |
| 13 | `tests/reader_status.test.ts` (added cases) | Notify band: one line for each `notify` step, three at most, then `+<k> more in the pane`. A toast for a done, non-abstain, `needs_human` reading, once. None for an abstain. The `input` event clears the notify lines and the status line |
| 14 | `tests/priority_read_tool.test.ts` | `details` equals the Reading that the fake process port printed. `content` holds one text item: a headline, then that Reading as JSON. The fake `ctx.ui` records zero calls. The queue and the store record zero calls. No `session_file`: argv holds `ctx.sessionManager.getSessionFile()`. A given `session_file` wins. `open_question` writes a file and adds `--open-question <file>`. Switch off: still works. A failed process (exit 1, stderr line) gives a tool error with that line and no Reading. `PRIORITY_READ_TOOL` equals the `toolName` in `priority-read-call.jsonl` |
| 14 | `priority-dev/tests/reading/test_priority_read_fixture.py` | `read_transcript` and `build_brief` on the fixture: no brief item holds the `priority_read` call or its result. The next stop brief of that session is byte-equal to the brief of the same file with the two records removed |
| 24 | `tests/key_input.test.ts` | For `esc`, `↑`, `↓`, `PgUp`, `PgDn`: the legacy form, `\x1b[27u`, `\x1b[27;1u`, `\x1b[27;1:1u`, and the modifyOtherKeys form read as a press. `\x1b[27;1:2u` reads as a repeat and `\x1b[27;1:3u` as a release, and the same holds for `\x1b[1;1:2A` and `\x1b[1;1:3A`. A printable letter and a bracketed paste are not keys |
| 24 | `tests/pane_focus.test.ts` | `/priority-on`: the overlay opens, the fake handle records zero `focus()` calls, and a typed letter reaches the editor, not the pane. `/priority-pane` from hidden: open, zero `focus()` calls. `alt+p`: one `focus()` call. Focused pane, then `\x1b[27u`: unfocused and still visible. Then `\x1b[27;1:3u`: still visible and unfocused. Focused pane, then `\x1b[27;1:2u`: still focused. `↑` press then `\x1b[1;1:3A` release: the focused row moves once. A held question still opens the card focused. In OMP mode, the card modal closes on `\x1b[27u` and stays open on the release alone |
| 25 | `tests/pane_mouse.test.ts` | A left `press` on the open, unfocused pane returns `{ focus: true }` and the pane reads as focused. A `click`, a `release`, a `wheel`, a `move`, and a press of the `middle` or `right` button return `undefined` and change nothing. Setting `focused = false` on the component unfocuses the pane state, and `focused = true` focuses it, so the border colour follows. The bottom border line of the Pi pane holds `alt+p or click: focus` when unfocused and `esc: back to editor` when focused. A focused held question card shows `esc: back to editor`. In OMP mode the widget border holds `alt+shift+r: open card` and the card modal border holds `esc: close`. At width 36 the hint is cut and the line keeps its width. No assertion pins wording beyond these hint strings, which the IxD row defines |

**Live checks.** GREEN saves terminal captures under
`docs/plans/priority-dev-pi-extension/evidence-live/`. Use `tmux new-session`
with `pi` or `omp` in a made-up repo, and `tmux capture-pane -p -S -200`.

| Slice | Files |
|---|---|
| 12 | `slice-12-install.txt` (both install commands and their output, from a clean directory), `slice-12-pi.txt`, `slice-12-omp.txt` (captures: after `/priority-on`, during a running reading, after the reading is saved, after `alt+p`) |
| 13 | `slice-13-pi.txt`, `slice-13-omp.txt` (select, draft block lit, `s`, then the stale row), `slice-13-session-entries.txt` (the `priority.reading` and `priority.mark` lines of the session file after a reload, with the `sent` mark) |
| 14 | `slice-14-pi.txt`, `slice-14-omp.txt` (a capture of an agent turn that calls `priority_read`, with no pane drawn, plus the output of `uv run priority brief <that session file>` for the next stop, which holds no `priority_read` line) |
| 24 | `slice-24-pi.txt`, `slice-24-omp.txt` (after `/priority-on`, text typed into the editor shows there; after `alt+p` and a kitty `esc` sent as raw bytes (`tmux send-keys -H 1b 5b 32 37 75`), text typed shows in the editor and the pane stays open; in OMP, the card modal closes on the kitty `esc`) |
| 25 | `slice-25-pi.txt`, `slice-25-omp.txt` (Pi: the unfocused hint in the border; a left click sent as raw SGR bytes inside the pane, `tmux send-keys -H 1b 5b 3c 30 3b <x> 3b <y> 4d` then the release with `6d`, focuses it and the hint changes; typed text then goes to the pane; a click in the editor area gives the focus back. OMP: the widget hint, then the modal hint after `alt+shift+r`) |

Each capture file starts with the host name and version, the date, and the
command line, and holds the raw capture. A capture that a validator cannot
tie to a host and a date does not count.

## Risks & Open Questions

1. **Probe E1 is the base of this epic.** The facts in the table above are
   predictions. Slice 12 does not start until slice 4 is accepted. A
   difference stops the slice and goes to the main agent.
2. **The status line has no running text in the interaction design.** IxD 3.2
   sets the status line to empty, then `#<n> ready`, `needs you`, or `failed`.
   The slice 12 goal says the status line shows the running and done states.
   This design adds a running text: `reader_status.ts` sets it from the
   queue event `running`, with the reading number and `running…`, the same
   word that the `PaneHeader` and `StaleRow` use. The engineer decides if
   IxD 3.2 gets a row for it. Until then the text is not asserted word for
   word in the tests: a test checks the key, the number, and that the text
   clears when the reading is saved.
3. **`StorePort` over append-only entries.** `pi.appendEntry` cannot update
   or delete. `engine_ports.ts` keeps a map, and writes a new entry for each
   `readings:` or `marks:` change. `restore` keeps the last entry for each
   key. The pending record and the reader switch stay in memory. A reload
   therefore loses a pending record unless it also becomes an entry. This
   design stores it as a `priority.pending` entry (a type that 03 does not
   list). Slice 13 shows in its reload test that the record survives. If the
   host drops unknown entry types at a branch summary, the fallback is to
   fail the reading at the next `session_start` by the session file alone.
4. **A plain-object component for both hosts** (03, decision 3). If OMP's
   `ctx.ui.custom` needs `pi-tui` types, `reader_pane.ts` adds a second
   renderer over the same `paneLines`. The slice 12 live capture in OMP
   shows which case holds.
5. **Core in the install** (03, decision 4). Settled by the vendored copy
   (epic-E5 Risk 1). `slice-12-install.txt` records both installs.
6. **Mouse input.** Pi `handleMouse` (IxD 6.1) is optional. Slice 13 may skip
   it. No criterion needs it, and the engineer can add it later.
7. **Both stop events in both hosts.** Registering `agent_settled` in OMP, or
   `session_stop` in Pi, may throw or never fire. The probe record says
   which. If a host throws, `index.ts` registers only the event of its host
   and a host test shows it.
8. **Open conflict with 03.** None in the file table. 03 lists
   `tests/golden.test.ts` in the Pi tests; this design runs it in slice 12.
9. **Facts from the probe record (slice 4).** OMP keeps `alt+p` (its
   task-model picker), so the OMP focus key is another free key, and
   `/priority-pane` always works. The OMP overlay handle has no `focus()`,
   but a non-capturing overlay still receives keys. Pi fires `turn_end`
   twice on a held-tool turn; the dedupe key covers it. OMP's turn counter
   stays 0, so the dedupe key never uses it.
10. **The vendored core gains `pi`.** `tools/sync_core.mjs` and
   `core/vendored_copy.test.ts` list `claude-code` only after slice 10.
   Slice 12 adds `pi` to both, so `hosts/pi/core` is a checked copy.
11. **Key encodings (slice 24).** The pane reads raw input and imports no
   pi-tui. A host that turns on another keyboard mode can send a form that
   `key_input.ts` does not know. The test table names each form, and a
   new form needs a new row.
12. **Mouse mode (slice 25).** A click works only when Pi tracks the mouse:
   fullscreen TUI mode, and in tmux only with `set -g mouse on`. A terminal
   or multiplexer that keeps the mouse for itself sends nothing. The keyboard
   path stays the contract (IxD principle 2).
