// What each press on the pane does: select steps, answer questions, mark, and send (IxD 4.1, 5.2, 5.3).
// The pane and the fallback menu call these. The state is the reader's own, and a press changes it and then asks for a redraw.
import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { EMPTY_ACT, actAfter, actForReading, markAfter } from '../core/cards_generation/act_state'
import type { Act, Mark, Reading } from '../core/cards_generation/reading'
import { inDialog } from './dialog_guard'
import type { DialogGuard } from './dialog_guard'
import type { HeldActions, PaneActions, Step } from '../reader_pane/pane_model'
import { editDraft, sendDraft } from './send_draft'
import { saveMark } from './session_marks'

// What the reader holds between presses. The queue owns the readings, and the session file keeps them.
export type ReaderState = {
  on: boolean
  running: boolean
  // A prompt went out since the newest reading. The card is dim until the next reading is saved.
  stale: boolean
  // The notify lines of the newest reading are showing. A prompt clears them.
  notes: boolean
  frame: number
  readings: Reading[]
  marks: Record<number, Mark>
  act: Act
}

export const newReaderState = (): ReaderState => ({ on: false, running: false, stale: false, notes: false, frame: 0, readings: [], marks: {}, act: EMPTY_ACT })

export type ActionDeps = {
  pi: ExtensionAPI
  state: ReaderState
  ctx(): ExtensionContext | undefined
  refresh(): void
  unfocus(): void
  hide(): void
  // OMP draws the card as a modal over the editor, so a sent draft closes it.
  closeAfterSend: boolean
  // The keys of the question card. A held call belongs to the question hold, not to the reader state.
  held: HeldActions
  dialog: DialogGuard
}

export function createActions(d: ActionDeps): PaneActions {
  const { state } = d
  const newest = () => state.readings.at(-1)
  const shown = () => state.readings.find((r) => r.n === state.act.open) ?? newest()
  const live = () => newest() !== undefined && shown()?.n === newest()?.n
  const actNow = () => actForReading(state.act, newest()?.n ?? 0)

  // The selection belongs to the newest reading. A press clears the notice, and `fn` may set a new one.
  function change(fn: (a: Act) => Act): void {
    state.act = { ...fn({ ...actNow(), notice: '' }), n: newest()?.n ?? 0 }
    d.refresh()
  }

  // A mark belongs to the card that is shown. Its entry goes to the session file, and the pane draws it.
  function remember(r: Reading, mark: Mark): void {
    state.marks = { ...state.marks, [r.n]: mark }
    saveMark(d.pi, r.sessionId, r.n, mark)
  }

  function markShown(change: Partial<Mark>): void {
    const r = shown()
    if (!r) return
    remember(r, markAfter(state.marks[r.n], change, new Date().toISOString()))
    d.refresh()
  }

  async function send(): Promise<void> {
    const r = newest()
    const c = d.ctx()
    if (!r || !c || !live() || state.stale || state.running) return
    try {
      const out = await sendDraft(d.pi, c, r, actNow(), state.marks[r.n])
      if ('notice' in out) return change((a) => ({ ...a, notice: out.notice }))
      remember(r, out.mark)
      state.stale = true
      state.act = { ...out.act, n: r.n }
      d.refresh()
      if (d.closeAfterSend) d.hide()
    } catch (error) {
      change((a) => ({ ...a, notice: `Could not send: ${String((error as Error)?.message ?? error)}` }))
    }
  }

  async function edit(): Promise<void> {
    const r = newest()
    const c = d.ctx()
    if (!r || !c || !live() || state.stale || state.running) return
    const out = editDraft(c, r, actNow(), state.marks[r.n])
    if ('notice' in out) return change((a) => ({ ...a, notice: out.notice }))
    remember(r, out.mark)
    state.act = { ...out.act, n: r.n }
    d.refresh()
    d.unfocus()
  }

  // A cancelled dialog gives undefined and writes nothing.
  async function note(): Promise<void> {
    const r = shown()
    const text = r ? await inDialog(d.dialog, async () => d.ctx()?.ui.input(`Note for reading #${r.n}`, state.marks[r.n]?.note ?? '')) : undefined
    if (text !== undefined) markShown({ note: text })
  }

  async function other(key: string): Promise<void> {
    const [i, j] = key.split('.').map(Number)
    const step = shown()?.result?.steps[i as number] as Step | undefined
    const ask = step?.detail?.questions?.[j as number]?.ask ?? 'Other'
    const text = await inDialog(d.dialog, async () => d.ctx()?.ui.input(ask, state.act.other[key] ?? ''))
    if (text !== undefined) change((a) => actAfter(a, { kind: 'answer', key, text }))
  }

  return {
    toggleStep(i) {
      if (live()) change((a) => actAfter(a, { kind: 'toggle-step', i }))
    },
    pick(key, label, multi) {
      if (live()) change((a) => actAfter(a, { kind: 'pick', key, label, multi }))
    },
    toggleSummary: () => change((a) => actAfter(a, { kind: 'toggle-summary' })),
    // The newest reading is the live card, so opening it clears `open`.
    open: (n) => change((a) => actAfter(a, { kind: 'open', n: n === newest()?.n ? null : n })),
    mark: (v) => markShown({ verdict: v }),
    send,
    edit,
    note,
    other,
    unfocus: d.unfocus,
    hide: d.hide,
    held: d.held,
  }
}
