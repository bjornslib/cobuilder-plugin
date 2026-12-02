// The keys of the focused pane while a question is held (IxD 4.1, 8.1): the picks, Other, Send, and Decline.
// Esc and the scroll keys stay in reader_pane.ts. Edit and the mark keys do nothing on this card.
import type { HeldQuestion } from './core/cards_generation/reading'
import type { PaneActions, PaneState } from './pane_model'
import { heldItems } from './question_pane'
import type { HeldItem } from './question_pane'

const UP = '\x1b[A'
const DOWN = '\x1b[B'

type Press = { held: HeldQuestion; state: PaneState; a: PaneActions; items: HeldItem[]; at: HeldItem | undefined }

// The focus wraps: down from the last option goes to the first, and up from the first goes to the last.
function move(p: Press, by: number): void {
  const n = p.items.length
  if (n) p.state.focusedRow = (Math.min(p.state.focusedRow, n - 1) + by + n) % n
}

const pickAt = (p: Press): void => (p.at ? p.a.held.pick(p.at.i, p.at.label) : undefined)

// A digit picks that option of the focused question.
function pickNth(p: Press, n: number): void {
  const option = p.at ? p.held.questions[p.at.i]?.options[n - 1] : undefined
  if (p.at && option) p.a.held.pick(p.at.i, option.label)
}

const KEYS: Record<string, (p: Press) => void> = {
  [UP]: (p) => move(p, -1),
  [DOWN]: (p) => move(p, 1),
  ' ': pickAt,
  '\r': pickAt,
  '\n': pickAt,
  o: (p) => (p.at ? void p.a.held.other(p.at.i) : undefined),
  s: (p) => void p.a.held.send(),
  d: (p) => p.a.held.decline(),
}

export function pressQuestionKey(data: string, held: HeldQuestion, state: PaneState, a: PaneActions): void {
  const items = heldItems(held)
  const press: Press = { held, state, a, items, at: items[Math.min(state.focusedRow, items.length - 1)] }
  if (/^[1-9]$/.test(data)) pickNth(press, Number(data))
  else KEYS[data]?.(press)
}
