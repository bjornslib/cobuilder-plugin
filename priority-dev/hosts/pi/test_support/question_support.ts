// RED support for slice 15 (a Pi question in the pane): the questions of a held call, a fake Pi that holds one, and the helpers that
// read the pane. It builds on fake_pi.ts and act_support.ts and adds no recorder of its own to the fake host.
// The expected rows and answers come from the core (held_question.ts), loaded at run time so that a missing module fails on an assertion.
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, vi } from 'vitest'
import { SETTINGS, makeHost, readingAnswer, settle, until } from './fake_pi'
import type { ExecFn, HandleMode, Host } from './fake_pi'
import { DOWN, boot, instrument, lines, press } from './act_support'
import type { Recorder } from './act_support'
import { flat, inner } from './pane_support'

export const ASK = 'AskUserQuestion'
export const ASK_ID = 'toolu_01Q'

export type Question = { question: string; header?: string; multiSelect?: boolean; options: { label: string; description?: string }[] }
export type HeldShape = { toolUseId: string; questions: Question[]; picks: Record<number, string[]>; other: Record<number, string>; notice: string }

// Two questions in the shape of the AskUserQuestion input. Question 2 is multi-select.
export const QS: Question[] = [
  {
    question: 'Which store keeps the marks?',
    header: 'Store',
    multiSelect: false,
    options: [{ label: 'session file', description: 'One entry per mark in the session' }, { label: 'JSONL file', description: 'One file per session' }],
  },
  {
    question: 'Which checks run on save?',
    header: 'Checks',
    multiSelect: true,
    options: [{ label: 'Unit', description: 'Fast tests' }, { label: 'E2E', description: 'Browser tests' }, { label: 'Lint', description: 'Style checks' }],
  },
]

// The priority-dev folder of the settings file. The hold writes the question file under it, so it is a real folder.
export const DEV = mkdtempSync(join(tmpdir(), 'priority-pi-dev-'))
export const TMP_SETTINGS = { ...SETTINGS, priority_dev_dir: DEV }
export const askFile = (id = ASK_ID) => join(DEV, 'reports', 'logs', 'live', 'ask', `${id}.questions.json`)

export async function heldCore() {
  const url = new URL('../../../core/cards_generation/held_question.ts', import.meta.url)
  try {
    return await vi.importActual<any>(url.href)
  } catch (error) {
    return assert.fail(`the module core/cards_generation/held_question.ts must exist and load: ${String(error)}`)
  }
}

export const heldOf = (questions: Question[] = QS, over: Partial<HeldShape> = {}): HeldShape => ({ toolUseId: ASK_ID, questions, picks: {}, other: {}, notice: '', ...over })

// What `priority read` prints for the reading of a held question: a decide step for the first question.
export const QUESTION_STEPS = [
  { kind: 'ask_human', why_escalated: '', detail: { role: 'decide', questions: [{ ask: QS[0]?.question, options: [{ label: 'session file', detail: '' }, { label: 'JSONL file', detail: '' }], multi_select: false, free_text: false, helps: [] }] } },
]
export const questionAnswer = (over: Record<string, unknown> = {}) => readingAnswer({ stop_kind: 'question', status: 'waiting_answer', needs_human: true, steps: QUESTION_STEPS, ...over })

// An exec that holds the reading until `open()` runs. The question reading is "running" until then.
export function gatedExec() {
  const gate = Promise.withResolvers<void>()
  const exec: ExecFn = async () => {
    await gate.promise
    return questionAnswer()
  }
  return { exec, open: () => gate.resolve() }
}

export type Tool = { name: string; label: string; description: string; parameters: any; execute(id: string, params: unknown, signal: AbortSignal | undefined, update: unknown, ctx: unknown): Promise<any> }

export type Started = { host: Host; rec: Recorder; tool: Tool }

// A fake Pi with the package loaded. The settings point at a real folder. The session starts, and the reader is on unless `on` is false.
export async function begin(o: { handle?: HandleMode; exec?: ExecFn; settings?: Record<string, unknown> | null; on?: boolean } = {}): Promise<Started> {
  const host = makeHost({ handle: o.handle, exec: o.exec ?? (() => questionAnswer()) })
  const rec = instrument(host)
  await boot(host, 'settings' in o ? o.settings : TMP_SETTINGS)
  await host.fire('session_start', { reason: 'startup' })
  if (o.on !== false) await host.runCommand('priority-on')
  const tool = host.tools.get(ASK) as Tool | undefined
  assert.ok(tool, `index.ts registers the ${ASK} tool`)
  return { host, rec, tool }
}

export type Outcome = { kind: 'pending' } | { kind: 'value'; value: any } | { kind: 'error'; error: unknown }

// A call that is under way. `outcome()` reads the state of its promise at that moment.
export type Call = { promise: Promise<any>; outcome(): Outcome }

export function track(promise: Promise<any>): Call {
  let state: Outcome = { kind: 'pending' }
  promise.then((value) => { state = { kind: 'value', value } }, (error) => { state = { kind: 'error', error } })
  return { promise, outcome: () => state }
}

// The model's call. The ctx is the main session's unless a test gives another.
export function ask(s: Started, o: { id?: string; questions?: Question[]; signal?: AbortSignal; ctx?: unknown } = {}): Call {
  return track(s.tool.execute(o.id ?? ASK_ID, { questions: o.questions ?? QS }, o.signal, undefined, o.ctx ?? s.host.ctx))
}

// The same fake ctx with another session id, or with no UI.
export function ctxOf(host: Host, o: { id?: string; hasUI?: boolean }) {
  return { ...host.ctx, hasUI: o.hasUI ?? true, sessionManager: { ...host.ctx.sessionManager, getSessionId: () => o.id ?? host.ctx.sessionManager.getSessionId() } }
}

// The numbered question text appears on the question card only: a decide step of a reading quotes the same text with no number.
export const cardShown = (host: Host) => flat(lines(host)).includes(`1. ${QS[0]?.question}`)

// Waits until the hold shows its card.
export async function waitForCard(host: Host, what = 'the question card in the pane') {
  await until(() => cardShown(host), what)
}

type View = { questions: { no: number; text: string; header?: string; several: boolean; options: { label: string; description?: string; marker: string }[]; other: string }[]; draft: { text: string }; keys: { key: string; label: string }[] }

// Asserts that the lines of a pane hold every row of a question view, in the words of the core.
export function expectRows(paneLines: string[], view: View) {
  const text = flat(paneLines)
  for (const q of view.questions) {
    expect(text, `question ${q.no}`).toContain(`${q.no}. ${q.text}`)
    if (q.header) expect(text, `the header chip of question ${q.no}`).toContain(q.header)
    for (const o of q.options) {
      expect(text, `option ${o.label} with its marker`).toContain(`${o.marker} ${o.label}`)
      if (o.description) expect(text, `the description of ${o.label}`).toContain(o.description)
    }
    if (q.other) expect(text, `the Other row of question ${q.no}`).toContain(q.other)
  }
  expect(text.includes('(several)'), 'the several tag shows when a question takes several').toBe(view.questions.some((q) => q.several))
  for (const line of view.draft.text.split('\n').filter(Boolean)) expect(text, 'a draft line').toContain(line)
  for (const k of view.keys) expect(text, `the key ${k.key}`).toContain(`${k.key} ${k.label}`)
}

export const expectCard = (host: Host, view: View) => expectRows(lines(host), view)

// The row that holds the cursor of the pane, without its borders.
export const cursorRow = (host: Host) => lines(host).map(inner).find((l) => l.startsWith('› '))

// Moves the cursor with the down key until it rests on a row that holds `label`.
export async function focusOn(host: Host, label: string) {
  for (let i = 0; i < 16; i++) {
    if (cursorRow(host)?.includes(label)) return
    await press(host, DOWN)
  }
  assert.fail(`the cursor never reached a row with ${label}; it rests on ${cursorRow(host)}`)
}

// Picks one option: the cursor goes to it, then the key.
export async function pickOption(host: Host, label: string, key = '\r') {
  await focusOn(host, label)
  await press(host, key)
}

// What `select` answers when the person picks the options named in `script`, in order. A name that no option holds gives undefined (a closed dialog).
export function scriptSelect(rec: Recorder, script: string[]) {
  for (const name of script) rec.menu.push((_title, options) => options.find((o) => o.includes(name)))
}

// Gives the unawaited work time to run, then reads the state of the call.
export const settled = async (call: Call) => {
  await settle()
  await settle()
  return call.outcome()
}

// An error result: the call rejects, or it resolves with isError set.
export const isErrorResult = (o: Outcome) => o.kind === 'error' || (o.kind === 'value' && o.value?.isError === true)
