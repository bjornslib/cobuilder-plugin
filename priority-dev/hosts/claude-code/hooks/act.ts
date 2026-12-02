// What each press on the pane does: select steps, answer questions, mark, and send.
// Nothing reaches the session without a press of Send or Edit (ADR-0051).
import { atom, read, update } from 'claude-code'
import type { Act, Mark, Reading } from '../types'
import { EMPTY_ACT, actAfter, actForReading, markAfter } from '../core/cards_generation/act_state'
import type { ActChange } from '../core/cards_generation/act_state'
import { draftOf } from '../core/cards_generation/draft_text'
import { scrollPaneToTop } from './reader'

export const EMPTY: Act = EMPTY_ACT
const act = atom({ plugin: 'cobuilder-priority', key: 'act' } as const, EMPTY)
const tick = atom({ plugin: 'cobuilder-priority', key: 'tick' } as const, 0)

export const marksKey = (sessionId: string) => `marks:${sessionId}`

// The selection belongs to one reading. A newer reading starts with an empty one.
export async function actFor($: any, newest: number): Promise<Act> {
  return actForReading(await read($, act), newest)
}

async function change($: any, newest: number, fn: (a: Act) => Act): Promise<void> {
  const current = await actFor($, newest)
  await update($, act, () => ({ ...fn(current), n: newest }))
}

function press($: any, n: number, c: ActChange): Promise<void> {
  return change($, n, (a) => actAfter(a, c))
}

export function toggleStep($: any, n: number, i: number): Promise<void> {
  return press($, n, { kind: 'toggle-step', i })
}

export function pick($: any, n: number, key: string, label: string, multi: boolean): Promise<void> {
  return press($, n, { kind: 'pick', key, label, multi })
}

export function answer($: any, n: number, key: string, text: string): Promise<void> {
  return press($, n, { kind: 'answer', key, text })
}

export async function toggleSummary($: any): Promise<void> {
  await update($, act, (a) => actAfter(a, { kind: 'toggle-summary' }))
}

// An opened card starts at the top of the pane body.
export async function openCard($: any, n: number | null): Promise<void> {
  await update($, act, (a) => actAfter(a, { kind: 'open', n }))
  await scrollPaneToTop($)
}

export function draftFor(r: Reading, a: Act) {
  return draftOf(r.result?.steps ?? [], a.steps, a.picks, a.other)
}

export async function saveMark($: any, sessionId: string, n: number, change: Partial<Mark>): Promise<void> {
  const key = marksKey(sessionId)
  const marks = ((await $.store.get(key)) as Record<string, Mark> | undefined) ?? {}
  await $.store.set(key, { ...marks, [String(n)]: markAfter(marks[String(n)], change, new Date().toISOString()) })
  await update($, tick, (t) => t + 1)
}

// Send submits the draft as the person. Edit puts it in the prompt box. Both record it on the mark.
export async function send($: any, r: Reading, how: 'submit' | 'fill'): Promise<void> {
  const draft = draftFor(r, await actFor($, r.n))
  if (!draft.steps.length) {
    await change($, r.n, (a) => ({ ...a, notice: 'Nothing to send yet' }))
    return
  }
  if (how === 'submit') {
    await $.prompt.submit({ text: draft.text, asUser: true })
  } else if (!(await $.prompt.fill({ text: draft.text, mode: 'replace' })).isFilled) {
    await change($, r.n, (a) => ({ ...a, notice: 'The prompt box is not available' }))
    return
  }
  $.ui.status(undefined)
  await saveMark($, r.sessionId, r.n, { sent: { how, steps: draft.steps, text: draft.text, at: new Date().toISOString() } })
  await change($, r.n, (a) => ({ ...a, steps: [], picks: {}, other: {}, notice: '' }))
}
