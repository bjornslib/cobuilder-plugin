// The pure part of a held AskUserQuestion call: its answer, how a press changes it, and the rows of the question card.
// Both hosts take the answer shape and the card rows from here (ADR-0053, split parity).
import type { HeldQuestion, Question } from './reading'

// The answer of a call, keyed by question text. A decline holds `response` and no answers.
export type AskResult = { questions: Question[]; answers: Record<string, string>; response?: string }

export const DECLINED = 'The user declined to answer these questions.'

// Other text replaces the picks of its question. Blank text counts as none.
export function typedOr(held: HeldQuestion, i: number): string[] {
  const text = (held.other[i] ?? '').trim()
  return text ? [text] : (held.picks[i] ?? [])
}

export const answeredCount = (held: HeldQuestion): number => held.questions.filter((_, i) => typedOr(held, i).length > 0).length

export const allAnswered = (held: HeldQuestion): boolean => held.questions.length > 0 && answeredCount(held) === held.questions.length

export function answerOf(held: HeldQuestion): AskResult {
  const answers = held.questions.map((q, i) => [q.question, typedOr(held, i).join(', ')])
  return { questions: held.questions, answers: Object.fromEntries(answers) }
}

export type HeldChange =
  | { kind: 'pick'; i: number; label: string }
  | { kind: 'other'; i: number; text: string }
  | { kind: 'notice'; text: string }

// A single choice keeps one pick. A multi choice toggles the label. A pick or an Other text clears the notice.
function picked(held: HeldQuestion, i: number, label: string): HeldQuestion {
  const current = held.picks[i] ?? []
  const several = held.questions[i]?.multiSelect === true
  const next = !several ? [label] : current.includes(label) ? current.filter((l) => l !== label) : [...current, label]
  return { ...held, notice: '', picks: { ...held.picks, [i]: next } }
}

export function heldAfter(held: HeldQuestion, change: HeldChange): HeldQuestion {
  if (change.kind === 'pick') return picked(held, change.i, change.label)
  if (change.kind === 'other') return { ...held, notice: '', other: { ...held.other, [change.i]: change.text } }
  return { ...held, notice: change.text }
}

export type QuestionView = {
  questions: {
    no: number
    text: string
    header?: string
    several: boolean
    options: { label: string; description?: string; marker: '[ ]' | '[•]' | '[x]' }[]
    other: string
  }[]
  draft: { text: string; source: string | null; lit: boolean }
  notice: string
  keys: { key: 's' | 'd'; label: string; enabled: boolean }[]
}

function viewOf(held: HeldQuestion, q: Question, i: number): QuestionView['questions'][number] {
  const several = q.multiSelect === true
  const picks = held.picks[i] ?? []
  const options = q.options.map((o) => ({
    label: o.label,
    ...(o.description ? { description: o.description } : {}),
    marker: picks.includes(o.label) ? (several ? ('[x]' as const) : ('[•]' as const)) : ('[ ]' as const),
  }))
  return { no: i + 1, text: q.question, ...(q.header ? { header: q.header } : {}), several, options, other: `Other: ${(held.other[i] ?? '').trim() || 'o to type'}` }
}

// The draft names each answered question and its answer, the way the live card names a sent draft.
export function questionView(held: HeldQuestion): QuestionView {
  const lines = held.questions.flatMap((q, i) => (typedOr(held, i).length ? [`${q.question} → ${typedOr(held, i).join(', ')}`] : []))
  const n = answeredCount(held)
  const ready = allAnswered(held)
  return {
    questions: held.questions.map((q, i) => viewOf(held, q, i)),
    draft: { text: lines.join('\n'), source: n ? `Source: ${n} answer${n === 1 ? '' : 's'}` : null, lit: ready },
    notice: held.notice,
    keys: [{ key: 's', label: 'Send', enabled: ready }, { key: 'd', label: 'Decline to answer', enabled: true }],
  }
}
