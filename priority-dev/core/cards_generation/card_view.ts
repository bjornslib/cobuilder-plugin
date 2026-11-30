// The data of a card: what each host draws, with no layout. cardView(reading, act, mark, live) is the whole card.
// `at` stays the ISO string, so the card does not depend on the time zone.
import type { Act, Mark, Reading, Verdict } from './reading'
import { canSend, draftOf, visibleNo } from './draft_text'
import { abstainName, priorityName, statusName, stepName } from './plain_names'

type Step = Record<string, any>

export type CardView = {
  n: number
  at: string
  state: 'running' | 'done' | 'failed'
  head: { status: string; priority: string | null; needsYou: boolean; scoreTag: 'score unproven' | null; abstain: string | null }
  digest: { ran: string; result: string; openItems: string[] } | null
  steps: { i: number; no: number | null; kind: string; text: string; selected: boolean; sendable: boolean }[]
  draft: { text: string; steps: number[] } | null
  keys: { key: string; label: string; enabled: boolean }[]
}

// The row of an abstained reading: the plain reason, with its detail in brackets.
function abstainText(r: Reading): string | null {
  const ab = r.result?.abstain
  return ab ? `${abstainName(ab.reason)}${ab.detail ? ` (${ab.detail})` : ''}` : null
}

export function statusText(r: Reading): string {
  if (r.state === 'failed') return `failed: ${r.error ?? ''}`
  const abstain = abstainText(r)
  if (abstain) return `abstain · ${abstain}`
  const status = r.result?.status
  return status ? statusName(status) : '-'
}

// Only the newest card can send, and only when one of its steps can enter a draft.
export function sendableNow(r: Reading, live: boolean): boolean {
  return live && (r.result?.steps ?? []).some(canSend)
}

// The text after the name of a step that has a body.
export function stepBody(step: Step): string {
  switch (step.kind) {
    case 'reply': return `"${step.text}"`
    case 'send_feedback': return step.notes
    case 'approve_gate': return step.gate
    case 'deny_permission': return step.reason ?? ''
    case 'ask_human': return step.detail?.role === 'do' ? (step.detail.steps ?? []).join('; ') : step.detail?.artifact ?? ''
    default: return ''
  }
}

// The footer of a draft names the picked steps: one step with its name, or the numbers of several.
export function sourceOf(steps: Step[], picked: number[]): string | undefined {
  if (!picked.length) return undefined
  const numbers = picked.map((i) => visibleNo(steps, i))
  if (picked.length > 1) return `Source: steps ${numbers.join(', ')}`
  return `Source: step ${numbers[0]} ${stepName(steps[picked[0] as number] as Step)}`
}

// The closed pane shows one line of the newest reading in plain words.
export function bandLine(r: Reading): string {
  const res = r.result
  const state = r.state === 'failed' ? 'failed' : res?.abstain ? `abstain · ${abstainName(res.abstain.reason)}` : statusName(res?.status ?? '')
  const parts = [`Priority reader · #${r.n}`, res?.priority ? priorityName(res.priority) : '', state, res?.needs_human ? 'needs you' : '']
  return parts.filter(Boolean).join(' · ')
}

// The label of the Right or Wrong key. A narrow pane shows one glyph, and brackets show the mark.
export function verdictLabel(mark: Mark | undefined, v: Verdict, wide: boolean): string {
  const marked = mark?.verdict === v
  if (!wide) return marked ? `[${v === 'right' ? '✓' : '✗'}]` : (v === 'right' ? '✓' : '✗')
  const label = v === 'right' ? 'Right' : 'Wrong'
  return marked ? `${label} ✓` : label
}

export function summaryLabel(closed: boolean, wide: boolean): string {
  return wide ? (closed ? 'Show summary' : 'Hide summary') : (closed ? '▸' : '▾')
}

function stepViews(r: Reading, act: Act, live: boolean): CardView['steps'] {
  const steps = (r.result?.steps ?? []) as Step[]
  return steps.map((s, i) => ({
    i,
    no: s.kind === 'notify' ? null : visibleNo(steps, i),
    kind: String(s.kind),
    text: stepName(s),
    selected: live && canSend(s) && act.steps.includes(i),
    sendable: live && canSend(s),
  }))
}

function keyViews(r: Reading, act: Act, mark: Mark | undefined, live: boolean): CardView['keys'] {
  const idle = act.steps.length > 0
  const send = sendableNow(r, live)
  return [
    ...(send ? [{ key: 's', label: 'Send', enabled: idle }, { key: 'e', label: 'Edit', enabled: idle }] : []),
    { key: 'r', label: verdictLabel(mark, 'right', true), enabled: true },
    { key: 'w', label: verdictLabel(mark, 'wrong', true), enabled: true },
    { key: 'm', label: summaryLabel(act.summaryClosed, true), enabled: true },
  ]
}

export function cardView(r: Reading, act: Act, mark: Mark | undefined, live: boolean): CardView {
  const res = r.result
  const digest = r.digest ? { ran: r.digest.ran, result: r.digest.result, openItems: Array.isArray(r.digest.open_items) ? [...r.digest.open_items] : [] } : null
  return {
    n: r.n,
    at: r.at,
    state: r.state,
    head: {
      status: statusText(r),
      priority: res?.priority ? priorityName(res.priority) : null,
      needsYou: Boolean(res?.needs_human),
      scoreTag: r.score_holds === false ? 'score unproven' : null,
      abstain: abstainText(r),
    },
    digest,
    steps: stepViews(r, act, live),
    draft: sendableNow(r, live) ? draftOf((res?.steps ?? []) as Step[], act.steps, act.picks, act.other) : null,
    keys: keyViews(r, act, mark, live),
  }
}
