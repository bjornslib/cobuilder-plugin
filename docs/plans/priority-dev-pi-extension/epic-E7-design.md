# Epic Technical Solution Design: E7 — Questions

Feature: priority-dev-pi-extension
Epic ID: E7

Slices 15 and 16. This design follows `03-program-design.md` (E7 file
table, "Pi question hold" call stack), `contracts.md` ("Host events",
"Question tool" row), `interaction-design.md` (IxD) sections 5.4, 5.5, 4.1,
and 7.4, `ui-spec.jsonc` (`QuestionCard`, `OptionRow`, `DraftBlock`,
`HostDialog`), ADR-0052 (the Claude Code hold), and ADR-0053. It uses the
file and the queue of E6.

## Scope and Intent

**Outcome.** With the reader on, a main-loop question call in Pi opens the
question card in the pane. The call waits. The engineer picks answers and
presses `s`, and the call returns the answers. A reading of that point
(`stop_kind: question`) fills in under the card. The reading never changes
the picks. In OMP, the same happens only if probe E1 shows that the `ask`
call can be held. If it cannot, OMP's own dialog opens as usual and the
reader adds nothing (IxD 5.5, decision 4 of 2026-11-25).

**Host facts depend on probe E1.** Slice 4 writes
`priority-dev/probes/host-probe/probe-record.md`. Slice 15 and slice 16 read
it before RED starts.

| Fact | Used by | If the record says otherwise |
|---|---|---|
| A Pi tool `execute()` can wait without a limit for the engineer (ADR-0052 found a 10-second limit on the Claude Code `tool.call` hook, so this is a real risk) | slice 15 | A limit exists: the hold uses the mechanism that the record names, and the test pins that mechanism. If no mechanism holds past the limit, slice 15 ends with the host dialog path only, and the main agent decides |
| `execute()` gets an abort signal when the person interrupts | slice 15 | No signal: the card is removed at the next `input` event (the core's `dropHeld`, IxD 4.1 last row) |
| The package can tell a main-loop call from a subagent call | slice 15, 16 | The record names the field. The test uses that field |
| The OMP `ask` call can be held, and how: an override of `ask`, or a raised `toolCallTimeoutMs` | slice 16 | This is the branch of slice 16 |
| The shape of the OMP `ask` input and its result | slice 16 (hold branch) | The mapping in `question_file.ts` follows the record, not this design |
| `ctx.ui.select` and `ctx.ui.input` exist in both hosts | slice 15 fallback | The host dialog path cannot run: the tool returns the error result of IxD 7.4 |

A difference that no row covers stops the slice. The GREEN agent writes it
in `docs/plans/priority-dev-pi-extension/evidence-live/E7-host-differences.md`
and reports it to the main agent.

**Out of the epic.** The tool `priority_read` (E6), the Claude Code hold
(ADR-0052, unchanged), and any read-only card beside the OMP dialog (the
engineer refused it).

## Files Touched

Under `priority-dev/` unless stated.

| Path | Slice | Job |
|---|---|---|
| `hosts/pi/question_hold.ts` | 15, 16 | The `AskUserQuestion` tool of the package, the hold, the host dialog fallback, and (slice 16) the OMP `ask` branch |
| `hosts/pi/question_file.ts` | 15, 16 | `questions[]` to the open-question file. A call with no `questions[]` gives none |
| `hosts/pi/reader_pane.ts` | 15 | Draws `QuestionCard` and takes the keys `s`, `d`, `o`, and the picks |
| `hosts/pi/session_marks.ts` | 15 | `recordAnswers`: the answers on the mark, now or when the reading lands |
| `hosts/pi/index.ts` | 15, 16 | Registers the tool. Slice 16 registers the OMP hook, or nothing |
| `core/cards_generation/held_question.ts` | 15 | **Not in `03-program-design.md`.** Pure: `allAnswered`, `answeredCount`, `typedOr`, `answerOf`, `heldAfter`, and the card view of a held question. Ported from `hosts/claude-code/hooks/hold.ts` and `ask.ts`. See the conflict note below |
| `core/cards_generation/held_question.test.ts` | 15 | Core tests beside the module |
| `hosts/pi/tests/question_hold.test.ts` | 15, 16 | |
| `hosts/pi/tests/question_file.test.ts` | 15, 16 | |
| `hosts/pi/tests/reader_pane.test.ts` | 15 | Added cases for the question card |
| `docs/plans/priority-dev-pi-extension/evidence-live/slice-15-pi.txt` | 15 | Live capture |
| `docs/plans/priority-dev-pi-extension/evidence-live/slice-16-omp.txt` | 16 | Live capture of the branch that the probe chose |

**Conflict with 03.** 03 puts `Question` and `HeldQuestion` in
`core/cards_generation/reading.ts` (E5), but it lists no pure functions for a held
question in the core. The Claude Code plugin keeps them in
`hooks/hold.ts`. The split-parity rule (ADR-0053) says the answer shape and
the card rows must come from the core, so slice 15 adds
`core/cards_generation/held_question.ts`. The Claude Code plugin keeps its own copy
(its 25 tests stay unchanged), and moving it onto the core is a later
decision. If the main agent rejects the new file, the same functions go in
`hosts/pi/question_hold.ts`, and the criteria of slice 15 that name the core
then name that file. `02-architecture.md` lists `core/cards_generation/` as holding
card view and answer labels, so the new file fits its layout.

## Types & Signatures

```ts
// core/cards_generation/held_question.ts
export type AskResult = { questions: Question[]; answers: Record<string, string>; response?: string }
export const DECLINED = 'The user declined to answer these questions.'
export function typedOr(h: HeldQuestion, i: number): string[]          // Other text replaces the picks
export function answeredCount(h: HeldQuestion): number
export function allAnswered(h: HeldQuestion): boolean
export function answerOf(h: HeldQuestion): AskResult                   // { questions, answers: { '<question text>': '<answer>' } }; a multi-select answer is comma-joined
export type HeldChange =
  | { kind: 'pick'; i: number; label: string }
  | { kind: 'other'; i: number; text: string }
  | { kind: 'notice'; text: string }
export function heldAfter(h: HeldQuestion, c: HeldChange): HeldQuestion
export type QuestionView = {
  questions: { no: number; text: string; header?: string; several: boolean; options: { label: string; description?: string; marker: '[ ]' | '[•]' | '[x]' }[]; other: string }[]
  draft: { text: string; source: string | null; lit: boolean }
  notice: string
  keys: { key: 's' | 'd'; label: string; enabled: boolean }[]
}
export function questionView(h: HeldQuestion): QuestionView

// hosts/pi/question_file.ts
export function questionsOf(input: unknown): Question[] | null          // null: no questions[] (an HTML-only call)
export function writeQuestionFile(fs: { write(path: string, text: string): Promise<void> }, devDir: string, toolUseId: string, questions: Question[]): Promise<string>
//   path: <priority_dev_dir>/reports/logs/live/ask/<toolUseId>.questions.json

// hosts/pi/question_hold.ts
export const ASK_TOOL = 'AskUserQuestion'
export type AskParams = { questions: Question[] }
export type AskToolResult = { content: [{ type: 'text'; text: string }]; details: AskResult }
export type QuestionHold = {
  execute(toolCallId: string, params: AskParams, signal: AbortSignal | undefined, ctx: ExtensionContext): Promise<AskToolResult>
  send(): Promise<void>        // the pane calls it on `s`
  decline(): void              // on `d`
  held(): HeldQuestion | null
  drop(): void                 // the abort signal, or the next prompt, removes the card
}
export function createQuestionHold(d: {
  pi: ExtensionAPI; ports: Ports; queue: ReaderQueue; getSettings(): Promise<SettingsResult>
  isOn(): boolean; isMainLoop(ctx: ExtensionContext): boolean
  openPane(focus: boolean): Promise<OverlayHandle | null>; redraw(): void
}): QuestionHold

// slice 16 only
export type OmpAskBranch = 'hold' | 'dialog-only'      // the branch that probe-record.md chose
export const OMP_ASK_BRANCH: OmpAskBranch              // a comment above it names the record and its line
export function registerOmpAsk(pi: ExtensionAPI, hold: QuestionHold, d: { isOn(): boolean; isMainLoop(ctx: ExtensionContext): boolean }): void
//   'hold': hooks the ask call as the record says. questions[] holds, an HTML-only call passes through.
//   'dialog-only': registers nothing for ask.
```

**Held call, step by step (Pi).**

```
execute(id, { questions }, signal, ctx)
  no UI (ctx.hasUI false)            -> error result: no person can answer          (IxD 7.4)
  switch off | subagent call         -> dialogs (select, input) per question, no reading  (IxD 5.4)
  settings missing                   -> dialogs, no reading
  held = { toolUseId, questions, picks: {}, other: {}, notice: '' }
  question_file.write -> queue.enqueue(StopJob { question })     // priority read --open-question
  openPane(focus: true)
  overlay handle null | enqueue throws -> hold fails: enqueue the reading if it can still run, open the dialogs, show the summary line in the notify band when the reading lands
  await Send | Decline | signal abort
  Send    -> answerOf(held) ; recordAnswers(mark) ; card removed ; resolve the Promise
  Decline -> { answers: {}, response: DECLINED } ; card removed
  abort   -> card removed, no result
```

Send never waits for the reading (ADR-0052). A reading that lands after Send
takes the stored answers onto its mark (`takeAnswers` in the Claude Code
plugin; `recordAnswers` here).

## Slice Decomposition

| Slice | Name | Depends on | Ends with |
|---|---|---|---|
| 15 | A Pi question in the pane | slice 4 record, E6 slices 12 and 13, slice 7 (`--open-question`), slice 10 (golden `question`) | The held call, the card, Send, Decline, the reading under the card, the dialog fallback |
| 16 | An OMP question | slice 15, slice 4 record | The branch that the record chose, and its test |

**Slice 15 detail.** The pane draws `QuestionCard` in place of the live card,
from `questionView`. Keys: `1`–`9` and `space`/`enter` pick, `o` opens
`ctx.ui.input` and writes Other, `s` sends when every question has an answer,
`d` declines, `esc` only unfocuses. `Edit` is always dim on this card. The
header shows `ready` while the question reading runs, and `StaleRow` does not
show for it (IxD 3.3).

**Slice 16 detail.** Read `probe-record.md` first. Two branches:

- **hold.** An `ask` call with `questions[]` in the main loop opens the same
  question card. Send answers the `ask` call in the result shape that the
  record quotes. An `ask` call with no `questions[]` (an HTML-only form)
  passes through, with no card, no file, and no reading. A subagent call
  passes through.
- **dialog-only.** `registerOmpAsk` registers nothing. An `ask` call in OMP
  opens OMP's dialog as usual. The reader adds no card, no file, no
  reading, and no mark. The next turn-end stop reads as usual.

The slice builds one branch. It does not build both. The test names the
branch it covers.

## Test Plan

Run `cd priority-dev && npm test --workspace hosts/pi`. Slice 15 also runs
`npm test --workspace core` for the core file. No test reaches a live model.
No test asserts prose wording. Expected card rows come from
`questionView`, and expected draft text comes from `core/golden_readings` (the
`question` file).

| Slice | File | Assertions |
|---|---|---|
| 15 | `core/cards_generation/held_question.test.ts` | `answerOf` gives `{ questions, answers }` with the question text as key. A multi-select answer is comma-joined. Other text replaces the picks of that question. `allAnswered` is false until each question has a pick or Other text. `heldAfter` pick on a single choice replaces, on a multi choice toggles. `questionView` markers are `[•]` for one choice and `[x]` for several. The draft is lit only when `allAnswered` |
| 15 | `tests/question_file.test.ts` | The file holds the questions as JSON and its path ends `reports/logs/live/ask/<id>.questions.json`. `questionsOf({questions: [...]})` gives the list. An input with no `questions[]` gives `null` |
| 15 | `tests/question_hold.test.ts` | Reader on, main loop: one `enqueue` with a `question` job, one `openPane(true)`, and the Promise stays pending. `send()` before all answered: pending, notice set. `send()` after: the Promise resolves with `details.answers` equal to `answerOf`, and the card is removed. `send()` resolves while the reading is still pending (Send never waits). The reading that lands later has `stop_kind: 'question'`, and the mark holds the answers (answers first or reading first, both orders). `decline()` resolves with `DECLINED`. An abort signal removes the card and resolves no answer. The reading never changes `picks` or `other`. Switch off, subagent, or settings missing: `ctx.ui.select` called once per question, `enqueue` zero calls, no card. Overlay handle null: dialogs open and the reading is still enqueued. `ctx.hasUI` false: an error result and zero dialogs. Other typed through `ctx.ui.input` writes `other` |
| 15 | `tests/reader_pane.test.ts` (added cases) | For the golden `question` file, `paneLines` holds the rows of `questionView`. `s` and `d` call the hold. `Edit` is dim. The focused row starts on the first option of question 1 |
| 16 | `tests/question_hold.test.ts` (added cases) | **hold:** an `ask` input with `questions[]` enqueues one question job and opens the card. Send resolves the `ask` call with the result shape that the record quotes. An input with no `questions[]` enqueues nothing, writes no file, and opens no card. A subagent call enqueues nothing. **dialog-only:** an `ask` event leaves the fake `pi` with zero queue calls, zero `ui.custom` calls, zero file writes, and zero store writes. A later turn-end stop still reads |
| 16 | `tests/question_file.test.ts` (added case, hold branch) | The OMP `ask` input shape in the record maps to `Question[]`. The HTML-only shape gives `null` |

**Live checks.** GREEN saves captures with `tmux capture-pane -p -S -200`.
Each file starts with the host name and version, the date, and the command
line.

| Slice | File | Content |
|---|---|---|
| 15 | `evidence-live/slice-15-pi.txt` | Pi with the reader on: the card on screen after a real `AskUserQuestion` call, after Send with the agent's next message that shows it got the answers, and the reading under the card. A second capture for the fallback: the reader off, and the host dialog open |
| 16 | `evidence-live/slice-16-omp.txt` | **hold:** OMP with the card on screen and the answered `ask` call. **dialog-only:** OMP's own dialog on screen, and the pane absent. Also the `probe.jsonl` line (quoted) that shows the branch |

## Risks & Open Questions

1. **The hold may not work in Pi.** ADR-0052 found a 10-second limit on the
   Claude Code hook. The Pi tool `execute()` may have no limit, but probe
   E1 must show a hold of at least 3 minutes (the question of ADR-0052 that
   the live check never answered). Without that record, slice 15 stops.
2. **Main loop or subagent.** The package must tell them apart. The record
   names the field. A wrong guess would hold a subagent's question in the
   engineer's pane.
3. **Multi-select in a host dialog.** `ctx.ui.select` picks one item. A
   multi-select question in the fallback runs `select` again until the
   engineer picks a last item `Done`. This is a design choice that IxD 7.3
   does not state. The engineer can reject it.
4. **The OMP `ask` shape is unknown.** The mapping and the result shape of
   slice 16 come from the probe record. If the record shows an input that
   mixes `questions[]` and an HTML form, `questionsOf` maps the
   `questions[]` part and the call holds. The record decides.
5. **A reading that fails during a hold.** The card stays. The reading saves
   as failed (IxD 7.1). Send still works.
6. **The Claude Code plugin keeps its own hold.** Two holds exist after E7:
   the plugin's and the Pi package's. They share the core's `held_question.ts`
   only if a later slice moves the plugin onto it. This design does not.
7. **The new core file** (see the conflict note in "Files Touched").
8. **Typed keys reach a held card.** The held question card takes the focus
   on purpose. Keys that the person types into the editor at that moment go
   to the card: a space picks the focused option, and `s` sends it. The live
   test of slice 15 sent an answer that the person did not choose. On
   2026-12-03 the engineer accepted this with no guard
   (`evidence-live/slice-15-pi.txt`, section 7).
