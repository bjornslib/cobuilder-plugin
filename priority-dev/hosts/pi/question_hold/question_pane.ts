// The question card of a held AskUserQuestion call, drawn in place of the live card (IxD 6.2, ui-spec QuestionCard).
// Every row and every word comes from questionView of the core. This file only lays the rows out.
import { questionView } from '../core/cards_generation/held_question'
import type { QuestionView } from '../core/cards_generation/held_question'
import type { HeldQuestion } from '../core/cards_generation/reading'
import { box, para } from '../reader_pane/pane_text'
import type { Line, Seg } from '../reader_pane/pane_text'

// One row that the focus can rest on: an option of one question. `id` tells the renderer which row is focused.
export type HeldItem = { id: string; i: number; label: string }

const itemId = (i: number, label: string) => `q:${i}:${label}`

export const heldItems = (held: HeldQuestion): HeldItem[] =>
  held.questions.flatMap((q, i) => q.options.map((o): HeldItem => ({ id: itemId(i, o.label), i, label: o.label })))

// The keys of the card. Edit stays dim: a held answer goes back as the tool result, never as a prompt.
export function questionKeyLine(held: HeldQuestion): Line {
  const view = questionView(held)
  const send = view.keys.find((k) => k.key === 's')
  const decline = view.keys.find((k) => k.key === 'd')
  const keys: [string, boolean][] = [[`s ${send?.label}`, Boolean(send?.enabled)], ['e Edit', false], [`d ${decline?.label}`, Boolean(decline?.enabled)]]
  return keys.flatMap(([text, enabled], i): Line => [...(i ? [['  '] as Seg] : []), [text, enabled ? '' : 'dim']])
}

// The question text, then the header chip on the last row when it fits.
function titleRows(q: QuestionView['questions'][number], w: number): Line[] {
  const rows = para(`${q.no}. ${q.text}${q.several ? ' (several)' : ''}`, w, 'yellow')
  if (!q.header) return rows
  const last = rows[rows.length - 1] as Line
  const used = last.reduce((n, [text]) => n + [...text].length, 0)
  if (used + 2 + [...q.header].length <= w) return [...rows.slice(0, -1), [...last, ['  '], [q.header, 'dim']]]
  return [...rows, [[q.header, 'dim']]]
}

function questionRows(view: QuestionView, w: number, at: string | undefined): Line[] {
  return view.questions.flatMap((q, i) => {
    const options = q.options.flatMap((o) => [
      ...para(`${at === itemId(i, o.label) ? '› ' : ''}${o.marker} ${o.label}`, w, '', 2),
      ...(o.description ? para(o.description, w, 'dim', 6) : []),
    ])
    return [...titleRows(q, w), ...options, ...para(q.other, w, 'dim', 2)]
  })
}

function draftBlock(view: QuestionView, w: number): Line[] {
  const { draft } = view
  const body = [...para(draft.text || 'Provide your response', w - 4, draft.lit ? '' : 'dim'), ...(draft.source ? para(draft.source, w - 4, 'dim') : []), ...(view.notice ? para(view.notice, w - 4, 'red') : [])]
  return box('▸ WHAT WILL BE SENT', body, w, draft.lit ? 'cyan' : 'dim')
}

// The card: each question with its options, then the draft block. `at` is the id of the focused row.
export function questionCard(held: HeldQuestion, w: number, at: string | undefined): Line[] {
  const view = questionView(held)
  return [...questionRows(view, w, at), ...draftBlock(view, w)]
}

// The id of the focused row, or undefined when the pane is not focused.
export function focusedHeld(held: HeldQuestion, row: number): string | undefined {
  const items = heldItems(held)
  return items[Math.min(row, items.length - 1)]?.id
}
