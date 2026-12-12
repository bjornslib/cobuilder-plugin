// What the reader pane reads from its model: the card that is shown, and the rows that the focus can reach.
// Pure. Every word of a card comes from the core, and this file only picks rows.
import { cardView } from '../core/cards_generation/card_view'
import type { CardView } from '../core/cards_generation/card_view'
import type { Act, HeldQuestion, Mark, Reading, Verdict } from '../core/cards_generation/reading'

// The part of a step that the pane reads. The core types a step as a plain record.
export type StepQuestion = { ask: string; options: { label: string }[]; multi_select?: boolean; free_text?: boolean }
export type Step = Record<string, unknown> & { kind: string; detail?: { role?: string; questions?: StepQuestion[] } }

// `held` is the AskUserQuestion call that the pane holds. While it is set, the pane draws the question card in place of the live card.
export type PaneModel = { on: boolean; readings: Reading[]; marks: Record<number, Mark>; act: Act; running: boolean; stale: boolean; nextN: number; frame: number; held: HeldQuestion | null }
export type PaneState = { focusedRow: number; scrollOffset: number; focused: boolean; visible: boolean }

// What a press does on the question card: the pick and Other text of question `i`, Send, and Decline.
export type HeldActions = { pick(i: number, label: string): void; other(i: number): Promise<void>; send(): Promise<void>; decline(): void }

// What a press on the pane does. The host side (reader_actions.ts) holds the code, and the pane only calls it.
export type PaneActions = {
  toggleStep(i: number): void
  pick(key: string, label: string, multi: boolean): void
  send(): Promise<void>
  edit(): Promise<void>
  mark(verdict: Verdict): void
  note(): Promise<void>
  other(key: string): Promise<void>
  toggleSummary(): void
  open(n: number | null): void
  unfocus(): void
  hide(): void
  held: HeldActions
}

export const isDecide = (step: Step) => step.kind === 'ask_human' && step.detail?.role === 'decide'

// The reading that the card shows: the one that `act.open` names, or the newest.
export type Current = { shown: Reading; live: boolean; mark: Mark | undefined; view: CardView }

export function current(m: PaneModel): Current | null {
  const newest = m.readings.at(-1)
  if (!newest) return null
  const shown = m.readings.find((r) => r.n === m.act.open) ?? newest
  const live = shown.n === newest.n
  return { shown, live, mark: m.marks[shown.n], view: cardView(shown, m.act, m.marks[shown.n], live) }
}

// One row that the focus can rest on. `id` tells a renderer which row is focused.
export type FocusItem = { id: string } & (
  | { kind: 'step'; i: number }
  | { kind: 'option'; i: number; key: string; label: string; multi: boolean }
  | { kind: 'other'; key: string }
  | { kind: 'history'; n: number }
)

export const stepId = (i: number) => `step:${i}`
export const optionId = (key: string, label: string) => `option:${key}:${label}`
export const otherId = (key: string) => `other:${key}`
export const historyId = (n: number) => `history:${n}`

// The older readings, newest first. The History rows of the pane list them in this order.
export const olderThan = (m: PaneModel, shown: Reading): Reading[] => m.readings.filter((r) => r.n !== shown.n).reverse()

function questionItems(step: Step, i: number): FocusItem[] {
  return (step.detail?.questions ?? []).flatMap((q, j): FocusItem[] => {
    const key = `${i}.${j}`
    const options = q.options.map((o): FocusItem => ({ id: optionId(key, o.label), kind: 'option', i, key, label: o.label, multi: q.multi_select === true }))
    return [...options, ...(q.free_text ? [{ id: otherId(key), kind: 'other', key } as const] : [])]
  })
}

// The rows of the live card that take a press, in screen order, then the History rows.
// An older card has no draft, so it offers its History rows only.
export function focusItems(m: PaneModel): FocusItem[] {
  const now = current(m)
  if (!now) return []
  const steps = (now.shown.result?.steps ?? []) as Step[]
  const own = now.live
    ? now.view.steps.flatMap((v): FocusItem[] => (!v.sendable ? [] : isDecide(steps[v.i] as Step) ? questionItems(steps[v.i] as Step, v.i) : [{ id: stepId(v.i), kind: 'step', i: v.i }]))
    : []
  return [...own, ...olderThan(m, now.shown).map((r): FocusItem => ({ id: historyId(r.n), kind: 'history', n: r.n }))]
}

export function focusedItem(m: PaneModel, state: PaneState): FocusItem | undefined {
  const items = focusItems(m)
  return items[Math.min(state.focusedRow, items.length - 1)]
}
