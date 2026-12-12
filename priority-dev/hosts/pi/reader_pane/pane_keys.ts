// The selection and mark keys of the focused pane (IxD 8.1). Esc and the scroll keys stay in reader_pane.ts.
// A key only calls an action or moves the focus. The press changes nothing else, and nothing reaches the session without s or e.
import { actKey } from './key_input'
import type { Key } from './key_input'
import { current, focusItems, isDecide } from './pane_model'
import type { FocusItem, PaneActions, PaneModel, PaneState, Step } from './pane_model'
import { pressQuestionKey } from '../question_hold/question_keys'

type Press = { m: PaneModel; state: PaneState; a: PaneActions; items: FocusItem[]; at: FocusItem | undefined }

// The focus returns to the first row of the card that a press opens.
function opened(p: Press, n: number | null): void {
  p.a.open(n)
  p.state.focusedRow = 0
  p.state.scrollOffset = 0
}

// Space and enter: toggle a step, pick an option, type under Other, or open an older card.
function activate({ a, at }: Press): void {
  if (at?.kind === 'step') a.toggleStep(at.i)
  else if (at?.kind === 'option') a.pick(at.key, at.label, at.multi)
  else if (at?.kind === 'other') void a.other(at.key)
}

function activateRow(p: Press): void {
  if (p.at?.kind === 'history') opened(p, p.at.n)
  else activate(p)
}

// `h` jumps to the History rows. On an older card it returns to the live card.
function history(p: Press): void {
  const now = current(p.m)
  if (now && !now.live) return opened(p, null)
  const first = p.items.findIndex((item) => item.kind === 'history')
  if (first >= 0) p.state.focusedRow = first
}

// A digit toggles the step with that number. A step that decides through its answers takes no digit.
function digit(p: Press, no: number): void {
  const now = current(p.m)
  const step = now?.view.steps.find((v) => v.no === no && v.sendable)
  if (step && !isDecide((now?.shown.result?.steps ?? [])[step.i] as Step)) p.a.toggleStep(step.i)
}

function move(p: Press, by: number): void {
  const last = p.items.length - 1
  p.state.focusedRow = Math.max(0, Math.min(Math.min(p.state.focusedRow, last) + by, last))
}

// The keys that key_input.ts reads, in any encoding. A release or a wrong repeat never reaches them.
const NAMED: Partial<Record<Key, (p: Press) => void>> = {
  up: (p) => move(p, -1),
  down: (p) => move(p, 1),
  space: activateRow,
  enter: activateRow,
}

const KEYS: Record<string, (p: Press) => void> = {
  s: (p) => void p.a.send(),
  e: (p) => void p.a.edit(),
  r: (p) => p.a.mark('right'),
  w: (p) => p.a.mark('wrong'),
  n: (p) => void p.a.note(),
  m: (p) => p.a.toggleSummary(),
  h: history,
  o: (p) => (p.at?.kind === 'option' || p.at?.kind === 'other' ? void p.a.other(p.at.key) : undefined),
}

export function pressKey(data: string, m: PaneModel, state: PaneState, a: PaneActions): void {
  if (m.held) return pressQuestionKey(data, m.held, state, a)
  const items = focusItems(m)
  const press: Press = { m, state, a, items, at: items[Math.min(state.focusedRow, items.length - 1)] }
  const named = actKey(data)
  if (named) NAMED[named]?.(press)
  else if (/^[1-9]$/.test(data)) digit(press, Number(data))
  else KEYS[data]?.(press)
}
