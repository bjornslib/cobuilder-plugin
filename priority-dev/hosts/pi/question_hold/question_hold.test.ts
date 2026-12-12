// Slice 15: the AskUserQuestion tool of the Pi package holds the call in the pane (epic-E7-design, "Held call, step by step (Pi)", "Test Plan"; IxD 3.3, 4.1, 5.4, 7.3, 7.4).
// Block 1 drives createQuestionHold on injected deps. Block 2 runs the whole package on a fake Pi: the model's call, the keys of the pane, the reading under the card.
// Expected answers and rows come from the core (held_question.ts). The main loop is told from a subagent by the session id (the main agent's decision 3 of slice 15).
import { existsSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { SESSION_FILE, load, makeHost, readingAnswer, stopAndRead, until, within } from '../test_support/fake_pi'
import type { Host } from '../test_support/fake_pi'
import { BAND, ESC, instrument, lines, marks, press, text, widgetLines } from '../test_support/act_support'
import {
  ASK, ASK_ID, QS, TMP_SETTINGS, askFile, ask, begin, cardShown, ctxOf, cursorRow, expectCard, gatedExec, heldCore, heldOf, isErrorResult,
  pickOption, scriptSelect, settled, track, waitForCard,
} from '../test_support/question_support'
import type { Call } from '../test_support/question_support'
import { flat, inner } from '../test_support/pane_support'

const DECLINED = 'The user declined to answer these questions.'

// ---- 1. createQuestionHold on injected deps ---------------------------------------------------

type Job = { sessionId: string; transcript: string; repo: string; at: string; lastMessage: string; question?: { toolUseId: string; questions: unknown[]; file: string } }

async function unit(o: { on?: boolean; main?: boolean; pane?: 'handle' | 'none'; enqueueThrows?: boolean; settings?: unknown } = {}) {
  const mod = await load('question_hold/question_hold.ts')
  expect(typeof mod.createQuestionHold, 'question_hold.ts exports createQuestionHold').toBe('function')
  const host = makeHost()
  const rec = instrument(host)
  const jobs: Job[] = []
  const calls = { openPane: [] as boolean[], redraw: 0 }
  const values = new Map<string, unknown>()
  const ports = {
    process: { run: async () => ({ exitCode: 0, stdout: '', stderr: '' }) },
    store: {
      get: async (k: string) => values.get(k),
      set: async (k: string, v: unknown) => { values.set(k, v) },
      delete: async (k: string) => { values.delete(k) },
      keys: async () => [...values.keys()],
    },
    clock: { now: () => 1000, every: () => ({ cancel: () => undefined }) },
  }
  const queue = {
    enqueue: async (job: Job) => {
      if (o.enqueueThrows) throw new Error('the queue is down')
      jobs.push(job)
    },
    isBusy: () => false,
    isQuestionBusy: () => false,
  }
  const hold = mod.createQuestionHold({
    pi: host.pi,
    ports,
    queue,
    getSettings: async () => o.settings ?? { ok: true, settings: { ...TMP_SETTINGS, llm_api_key: '' } },
    isOn: () => o.on ?? true,
    isMainLoop: () => o.main ?? true,
    openPane: async (focus: boolean) => { calls.openPane.push(focus); return o.pane === 'none' ? null : {} },
    redraw: () => { calls.redraw++ },
  }) as {
    execute(id: string, params: { questions: unknown[] }, signal: AbortSignal | undefined, ctx: unknown): Promise<any>
    send(): Promise<void>
    decline(): void
    held(): Record<string, any> | null
    drop(): void
  }
  const run = (id = ASK_ID, signal?: AbortSignal, ctx: unknown = host.ctx): Call => track(hold.execute(id, { questions: QS }, signal, ctx))
  return { hold, host, rec, jobs, calls, run }
}

test('ASK_TOOL is AskUserQuestion, the name of the tool that the model calls', async () => {
  const mod = await load('question_hold/question_hold.ts')
  expect(mod.ASK_TOOL).toBe('AskUserQuestion')
  expect(mod.ASK_TOOL).toBe(ASK)
})

test('reader on, main loop: one question job is enqueued, the pane opens focused once, the call stays pending, and the card holds the call', async () => {
  const u = await unit()
  expect(u.hold.held(), 'nothing is held before a call').toBeNull()
  const call = u.run()
  await until(() => u.jobs.length > 0 && u.calls.openPane.length > 0, 'the job and the pane')
  expect(u.jobs.length, 'one enqueue').toBe(1)
  expect(u.calls.openPane, 'one openPane, with the focus').toEqual([true])
  const job = u.jobs[0] as Job
  expect(job.sessionId).toBe('S-pi-1')
  expect(job.transcript).toBe(SESSION_FILE)
  expect(job.repo).toBe('/work/app')
  expect(job.question).toEqual({ toolUseId: ASK_ID, questions: QS, file: askFile() })
  expect(JSON.parse(readFileSync(askFile(), 'utf8')), 'the question file holds the asked questions').toEqual(QS)
  expect(u.hold.held()).toEqual({ toolUseId: ASK_ID, questions: QS, picks: {}, other: {}, notice: '' })
  expect((await settled(call)).kind, 'the call waits for the person').toBe('pending')
})

test('send() before every question has an answer leaves the call pending and sets a notice on the held call', async () => {
  const u = await unit()
  const call = u.run()
  await until(() => u.hold.held() !== null, 'the held call')
  const before = u.calls.redraw
  await u.hold.send()
  expect((await settled(call)).kind, 'the call is still pending').toBe('pending')
  const held = u.hold.held()
  expect(held, 'the card stays').not.toBeNull()
  expect(typeof held?.notice === 'string' && held.notice.length > 0, 'a notice names what is missing').toBe(true)
  expect(u.calls.redraw, 'the pane redraws to show the notice').toBeGreaterThan(before)
  expect(marks(u.host), 'nothing is marked').toEqual([])
})

test('decline() answers with the decline text and no answers, and removes the card', async () => {
  const u = await unit()
  const call = u.run()
  await until(() => u.hold.held() !== null, 'the held call')
  u.hold.decline()
  const result = await within(1000, call.promise, 'the declined call')
  expect(result.details).toEqual({ questions: QS, answers: {}, response: DECLINED })
  expect(result.content.length).toBe(1)
  expect(result.content[0].type).toBe('text')
  expect(result.content[0].text, 'the model reads the decline text').toContain(DECLINED)
  expect(u.hold.held(), 'the card is removed').toBeNull()
  expect(marks(u.host), 'a decline marks no answers').toEqual([])
})

test('an abort signal removes the card and gives the call no answer', async () => {
  const u = await unit()
  const abort = new AbortController()
  const call = u.run(ASK_ID, abort.signal)
  await until(() => u.hold.held() !== null, 'the held call')
  const before = u.calls.redraw
  abort.abort()
  await until(() => u.hold.held() === null, 'the card to go after the abort')
  expect(u.calls.redraw, 'the pane redraws without the card').toBeGreaterThan(before)
  expect((await settled(call)).kind, 'no answer: the call does not resolve').not.toBe('value')
  expect(marks(u.host), 'no answers are marked').toEqual([])
})

test('drop() removes the card and gives the call no answer', async () => {
  const u = await unit()
  const call = u.run()
  await until(() => u.hold.held() !== null, 'the held call')
  u.hold.drop()
  expect(u.hold.held()).toBeNull()
  expect((await settled(call)).kind, 'no answer: the call does not resolve').not.toBe('value')
})

test('a call with no UI is an error result that says no person can answer, and nothing else runs', async () => {
  const u = await unit()
  const call = u.run(ASK_ID, undefined, ctxOf(u.host, { hasUI: false }))
  const outcome = await settled(call)
  expect(isErrorResult(outcome), 'the call is an error result').toBe(true)
  const message = outcome.kind === 'error' ? String((outcome.error as Error)?.message ?? outcome.error) : String(outcome.kind === 'value' ? outcome.value?.content?.[0]?.text : '')
  expect(message.trim().length, 'the result says why').toBeGreaterThan(0)
  expect(u.jobs, 'no reading').toEqual([])
  expect(u.calls.openPane, 'no pane').toEqual([])
  expect(u.host.selects, 'no dialog').toEqual([])
})

const DIALOG_CASES: [string, Parameters<typeof unit>[0]][] = [
  ['the reader switch is off', { on: false }],
  ['the call is a subagent call', { main: false }],
  ['the settings are missing', { settings: { ok: false, error: 'Set priority_dev_dir and program in ~/.config/cobuilder-priority/settings.json.' } }],
]

test.each(DIALOG_CASES)('%s: one select dialog for each single-choice question, no reading, no pane, and the answers reach the call', async (_name, o) => {
  const u = await unit(o)
  scriptSelect(u.rec, ['JSONL file', 'Unit', 'Lint', 'Done'])
  const result = await within(1000, u.run().promise, 'the dialog call')
  expect(u.jobs, 'no reading').toEqual([])
  expect(u.calls.openPane, 'no pane').toEqual([])
  expect(u.hold.held(), 'no card').toBeNull()
  expect(result.details.questions).toEqual(QS)
  expect(result.details.answers).toEqual({ [QS[0]?.question as string]: 'JSONL file', [QS[1]?.question as string]: 'Unit, Lint' })
  expect(result.details.response, 'an answered call has no decline text').toBeUndefined()
})

test('the dialogs show the question text and every option label, and a multi-select question runs select again until the item Done', async () => {
  const u = await unit({ on: false })
  scriptSelect(u.rec, ['session file', 'Unit', 'E2E', 'Done'])
  await within(1000, u.run().promise, 'the dialog call')
  const selects = u.host.selects
  expect(selects.length, 'one select for question 1, then three for question 2 (two picks and Done)').toBe(4)
  expect(selects[0]?.title).toContain(QS[0]?.question)
  for (const option of QS[0]?.options ?? []) expect(selects[0]?.options.some((o) => o.includes(option.label)), `question 1 offers ${option.label}`).toBe(true)
  expect(selects[0]?.options.includes('Done'), 'a single choice has no Done item').toBe(false)
  for (const s of selects.slice(1)) expect(s.title).toContain(QS[1]?.question)
  for (const option of QS[1]?.options ?? []) expect(selects[1]?.options.some((o) => o.includes(option.label)), `question 2 offers ${option.label}`).toBe(true)
  expect(selects[3]?.options.includes('Done'), 'the last dialog offers Done').toBe(true)
})

test('a pane that cannot open fails the hold: the reading is still enqueued, the dialogs open, and no card is held', async () => {
  const u = await unit({ pane: 'none' })
  scriptSelect(u.rec, ['session file', 'Lint', 'Done'])
  const result = await within(1000, u.run().promise, 'the call after a failed hold')
  expect(u.jobs.length, 'the reading still runs, beside the dialogs').toBe(1)
  expect(u.jobs[0]?.question?.toolUseId).toBe(ASK_ID)
  expect(u.host.selects.length, 'the dialogs opened').toBeGreaterThan(0)
  expect(u.hold.held()).toBeNull()
  expect(result.details.answers).toEqual({ [QS[0]?.question as string]: 'session file', [QS[1]?.question as string]: 'Lint' })
})

test('a queue that throws fails the hold: the dialogs open and no card is held', async () => {
  const u = await unit({ enqueueThrows: true })
  scriptSelect(u.rec, ['JSONL file', 'Unit', 'Done'])
  const result = await within(1000, u.run().promise, 'the call after a failed enqueue')
  expect(u.host.selects.length, 'the dialogs opened').toBeGreaterThan(0)
  expect(u.hold.held()).toBeNull()
  expect(result.details.answers).toEqual({ [QS[0]?.question as string]: 'JSONL file', [QS[1]?.question as string]: 'Unit' })
})

// ---- 2. The package on a fake Pi ---------------------------------------------------------------

test('the package registers AskUserQuestion with a label, a description, and an object schema with a questions array', async () => {
  const { tool } = await begin()
  expect(tool.name).toBe(ASK)
  expect(typeof tool.label === 'string' && tool.label.trim().length > 0, 'a label').toBe(true)
  expect(typeof tool.description === 'string' && tool.description.trim().length > 0, 'a description').toBe(true)
  expect(tool.parameters?.type, 'Pi needs an object schema').toBe('object')
  expect(tool.parameters?.properties?.questions?.type).toBe('array')
})

test('a main-loop call holds: the pane shows the card, one uv run priority read of the session file starts with the question file, and the call stays pending', async () => {
  const g = gatedExec()
  const s = await begin({ exec: g.exec })
  const call = ask(s)
  await waitForCard(s.host)
  await until(() => s.host.execCalls.length === 1, 'the question read')
  const exec = s.host.execCalls[0]
  expect(exec?.command).toBe('uv')
  expect(exec?.args.slice(0, 4)).toEqual(['run', 'priority', 'read', SESSION_FILE])
  expect(exec?.args[(exec?.args.indexOf('--open-question') ?? -2) + 1], 'the argv names the question file').toBe(askFile())
  expect(JSON.parse(readFileSync(askFile(), 'utf8'))).toEqual(QS)
  expectCard(s.host, (await heldCore()).questionView(heldOf()))
  expect((await settled(call)).kind).toBe('pending')
  g.open()
})

test('the card draws the rows of questionView, and the focus rests on the first option of question 1', async () => {
  const s = await begin()
  ask(s)
  await waitForCard(s.host)
  expectCard(s.host, (await heldCore()).questionView(heldOf()))
  expect(cursorRow(s.host), 'the cursor is on the first option of question 1').toMatch(/^› \[ \] session file/)
  expect(lines(s.host).map(inner).filter((l) => l.startsWith('› ')).length, 'one focused row').toBe(1)
})

test('a held question opens the pane with the focus when the pane is closed', async () => {
  const s = await begin()
  s.host.live()?.component.handleInput(ESC)
  s.host.live()?.component.handleInput(ESC)
  await until(() => s.host.live() === undefined, 'the pane to close')
  const opened = s.host.overlays.length
  ask(s)
  await waitForCard(s.host)
  expect(s.host.overlays.length, 'a new overlay').toBe(opened + 1)
  expect(s.host.live()?.focusCount, 'with the focus').toBeGreaterThanOrEqual(1)
})

test('a held question takes the focus back when the pane is open and unfocused', async () => {
  const s = await begin()
  const overlay = s.host.live()
  expect(overlay, 'the pane is open').toBeDefined()
  const before = overlay?.focusCount ?? 0
  ask(s)
  await waitForCard(s.host)
  expect(overlay?.focusCount, 'the pane is focused again').toBeGreaterThan(before)
})

test('enter picks the option under the cursor, and a second pick on a single choice replaces the first', async () => {
  const s = await begin()
  ask(s)
  await waitForCard(s.host)
  const core = await heldCore()
  await pickOption(s.host, 'session file')
  expectCard(s.host, core.questionView(core.heldAfter(heldOf(), { kind: 'pick', i: 0, label: 'session file' })))
  await pickOption(s.host, 'JSONL file', ' ')
  expectCard(s.host, core.questionView(core.heldAfter(core.heldAfter(heldOf(), { kind: 'pick', i: 0, label: 'session file' }), { kind: 'pick', i: 0, label: 'JSONL file' })))
  expect(flat(lines(s.host))).not.toContain('[•] session file')
})

test('space toggles the options of a multi-select question, and a second press on the same option removes it', async () => {
  const s = await begin()
  ask(s)
  await waitForCard(s.host)
  const core = await heldCore()
  await pickOption(s.host, 'Lint', ' ')
  await pickOption(s.host, 'Unit', ' ')
  let h = core.heldAfter(core.heldAfter(heldOf(), { kind: 'pick', i: 1, label: 'Lint' }), { kind: 'pick', i: 1, label: 'Unit' })
  expectCard(s.host, core.questionView(h))
  await pickOption(s.host, 'Lint', ' ')
  h = core.heldAfter(h, { kind: 'pick', i: 1, label: 'Lint' })
  expectCard(s.host, core.questionView(h))
})

test('s before every question has an answer keeps the call pending and shows the notice; s after sends, and Send never sends a prompt', async () => {
  const s = await begin()
  const call = ask(s)
  await waitForCard(s.host)
  await pickOption(s.host, 'session file')
  await press(s.host, 's')
  expect((await settled(call)).kind, 'one question has no answer yet').toBe('pending')
  expect(flat(lines(s.host)), 'the notice of the draft block').toContain('Answer each question first')
  await pickOption(s.host, 'Unit', ' ')
  await press(s.host, 's')
  const result = await within(1000, call.promise, 'the answered call')
  const core = await heldCore()
  const sent = core.heldAfter(core.heldAfter(heldOf(), { kind: 'pick', i: 0, label: 'session file' }), { kind: 'pick', i: 1, label: 'Unit' })
  expect(result.details).toEqual(core.answerOf(sent))
  expect(result.content.length).toBe(1)
  expect(result.content[0].type).toBe('text')
  expect(String(result.content[0].text).trim().length, 'the model reads the answers').toBeGreaterThan(0)
  expect(s.rec.sent, 'a held answer returns as the tool result, not as a prompt').toEqual([])
})

test('after Send the card is gone and the focus returns to the editor', async () => {
  const s = await begin()
  const call = ask(s)
  await waitForCard(s.host)
  const overlay = s.host.live()
  const before = overlay?.unfocusCount ?? 0
  await pickOption(s.host, 'session file')
  await pickOption(s.host, 'Unit', ' ')
  await press(s.host, 's')
  await within(1000, call.promise, 'the answered call')
  expect(cardShown(s.host), 'the question card is removed').toBe(false)
  expect(overlay?.unfocusCount, 'the pane gave the focus back').toBeGreaterThan(before)
})

test('d declines: the call resolves with the decline text and no answers, and the card goes', async () => {
  const s = await begin()
  const call = ask(s)
  await waitForCard(s.host)
  await press(s.host, 'd')
  const result = await within(1000, call.promise, 'the declined call')
  expect(result.details).toEqual({ questions: QS, answers: {}, response: DECLINED })
  expect(result.content[0].text).toContain(DECLINED)
  expect(cardShown(s.host)).toBe(false)
  expect(marks(s.host), 'no answers are marked').toEqual([])
})

test('esc on the held card only unfocuses the pane: the call stays pending and the card stays', async () => {
  const s = await begin()
  const call = ask(s)
  await waitForCard(s.host)
  const overlay = s.host.live()
  await press(s.host, ESC)
  expect(overlay?.unfocusCount).toBe(1)
  expect((await settled(call)).kind, 'esc declines nothing').toBe('pending')
  expect(cardShown(s.host), 'the card is still drawn').toBe(true)
})

test('e does nothing on the question card: no text reaches the editor, no prompt goes out, and the call stays pending', async () => {
  const s = await begin()
  const call = ask(s)
  await waitForCard(s.host)
  await pickOption(s.host, 'session file')
  await pickOption(s.host, 'Unit', ' ')
  await press(s.host, 'e')
  expect(s.rec.edits).toEqual([])
  expect(s.rec.sent).toEqual([])
  expect((await settled(call)).kind).toBe('pending')
  expect(cardShown(s.host)).toBe(true)
})

test('o opens the host input for the focused question, typed text replaces the picks in the answer, and a cancelled dialog writes nothing', async () => {
  const s = await begin()
  const call = ask(s)
  await waitForCard(s.host)
  const core = await heldCore()
  await pickOption(s.host, 'session file')
  s.rec.answers.push(undefined)
  await press(s.host, 'o')
  expect(s.rec.inputs.length, 'one input dialog').toBe(1)
  expect(String(s.rec.inputs[0]?.[0]), 'the dialog names the question').toContain(QS[0]?.question)
  expectCard(s.host, core.questionView(core.heldAfter(heldOf(), { kind: 'pick', i: 0, label: 'session file' })))
  s.rec.answers.push('Redis')
  await press(s.host, 'o')
  const typed = core.heldAfter(core.heldAfter(heldOf(), { kind: 'pick', i: 0, label: 'session file' }), { kind: 'other', i: 0, text: 'Redis' })
  expectCard(s.host, core.questionView(typed))
  await pickOption(s.host, 'Unit', ' ')
  await press(s.host, 's')
  const result = await within(1000, call.promise, 'the answered call')
  expect(result.details.answers[QS[0]?.question as string], 'Other text replaces the pick').toBe('Redis')
  expect(result.details.answers[QS[1]?.question as string]).toBe('Unit')
})

test('an abort signal removes the card from the pane and gives the call no answer', async () => {
  const s = await begin()
  const abort = new AbortController()
  const call = ask(s, { signal: abort.signal })
  await waitForCard(s.host)
  abort.abort()
  await until(() => !cardShown(s.host), 'the card to go after the abort')
  expect((await settled(call)).kind).not.toBe('value')
})

test('the next prompt (the input event) drops a held card and gives the call no answer', async () => {
  const s = await begin()
  const call = ask(s)
  await waitForCard(s.host)
  await s.host.fire('input', { text: 'next prompt', source: 'interactive' })
  await until(() => !cardShown(s.host), 'the card to go at the next prompt')
  expect((await settled(call)).kind).not.toBe('value')
})

// ---- the reading under the card ------------------------------------------------------------------

const headerRow = (host: Host) => inner(lines(host)[0] ?? '')

test('Send answers at once, while the reading is still running, and the reading that lands later is a question reading that holds the answers on its mark', async () => {
  const g = gatedExec()
  const s = await begin({ exec: g.exec })
  const call = ask(s)
  await waitForCard(s.host)
  await until(() => s.host.execCalls.length === 1, 'the reading to start')
  await pickOption(s.host, 'JSONL file')
  await pickOption(s.host, 'Unit', ' ')
  await pickOption(s.host, 'E2E', ' ')
  await press(s.host, 's')
  const result = await within(1000, call.promise, 'the answered call, with the reading still running')
  const core = await heldCore()
  const expected = core.answerOf(core.heldAfter(core.heldAfter(core.heldAfter(heldOf(), { kind: 'pick', i: 0, label: 'JSONL file' }), { kind: 'pick', i: 1, label: 'Unit' }), { kind: 'pick', i: 1, label: 'E2E' })).answers
  expect(result.details.answers).toEqual(expected)
  expect(s.host.entriesOf('priority.reading'), 'the reading has not landed').toEqual([])
  expect(marks(s.host), 'no mark yet: the answers wait for the reading').toEqual([])
  g.open()
  await until(() => s.host.entriesOf('priority.reading').length === 1, 'the reading to land')
  const reading = s.host.entriesOf('priority.reading')[0]
  expect(reading).toMatchObject({ stop_kind: 'question', toolUseId: ASK_ID, questions: QS })
  await until(() => marks(s.host).length > 0, 'the answers on the mark')
  expect(marks(s.host).at(-1)).toMatchObject({ sessionId: 'S-pi-1', n: reading.n, mark: { answers: expected } })
})

test('Send after the reading has landed puts the answers on the mark of that reading at once', async () => {
  const s = await begin()
  const call = ask(s)
  await waitForCard(s.host)
  await until(() => s.host.entriesOf('priority.reading').length === 1, 'the reading to land')
  expect(marks(s.host), 'no mark before Send').toEqual([])
  await pickOption(s.host, 'session file')
  await pickOption(s.host, 'Lint', ' ')
  await press(s.host, 's')
  const result = await within(1000, call.promise, 'the answered call')
  const reading = s.host.entriesOf('priority.reading')[0]
  expect(reading).toMatchObject({ stop_kind: 'question', toolUseId: ASK_ID })
  expect(marks(s.host).at(-1)).toMatchObject({ sessionId: 'S-pi-1', n: reading.n, mark: { answers: result.details.answers } })
})

test('the reading never changes the picks, and its summary fills in under the card', async () => {
  const g = gatedExec()
  const s = await begin({ exec: g.exec })
  const call = ask(s)
  await waitForCard(s.host)
  await pickOption(s.host, 'JSONL file')
  await pickOption(s.host, 'Lint', ' ')
  const core = await heldCore()
  const picked = core.heldAfter(core.heldAfter(heldOf(), { kind: 'pick', i: 0, label: 'JSONL file' }), { kind: 'pick', i: 1, label: 'Lint' })
  g.open()
  await until(() => s.host.entriesOf('priority.reading').length === 1, 'the reading to land')
  await until(() => flat(lines(s.host)).includes('The agent edited the pane.'), 'the summary under the card')
  expectCard(s.host, core.questionView(picked))
  const body = flat(lines(s.host))
  expect(body.indexOf(`1. ${QS[0]?.question}`), 'the summary sits under the question card').toBeLessThan(body.indexOf('The agent edited the pane.'))
  expect(body, 'the card replaces the live card: no proposed steps').not.toContain('Proposed steps')
  await press(s.host, 'd')
  await call.promise
})

test('while the question reading runs the header shows ready, not running, and it shows neither when the reading is saved', async () => {
  const g = gatedExec()
  const s = await begin({ exec: g.exec })
  const call = ask(s)
  await waitForCard(s.host)
  await until(() => headerRow(s.host).includes('ready'), 'ready in the header')
  expect(headerRow(s.host)).not.toContain('running')
  g.open()
  await until(() => s.host.entriesOf('priority.reading').length === 1, 'the reading to land')
  await until(() => !headerRow(s.host).includes('ready'), 'ready to go from the header')
  expect(headerRow(s.host)).not.toContain('running')
  await press(s.host, 'd')
  await call.promise
})

test('a question that follows an earlier reading shows no stale row, and the earlier reading is in the History', async () => {
  const g = gatedExec()
  const exec = (call: { args: string[] }) => (call.args.includes('--open-question') ? g.exec(call as never) : readingAnswer({ digest: { ran: 'Ran the first stop.', result: 'First result.', open_items: [] } }))
  const s = await begin({ exec: exec as never })
  await stopAndRead(s.host, 'L1')
  const call = ask(s)
  await waitForCard(s.host)
  await until(() => headerRow(s.host).includes('ready'), 'the question reading to run')
  expect(text(s.host), 'no stale row for the reading of a held question').not.toMatch(/Reading stop #/)
  expect(text(s.host), 'the earlier reading is in the History').toMatch(/History/)
  expect(text(s.host)).toMatch(/#1 \d\d:\d\d/)
  g.open()
  await press(s.host, 'd')
  await call.promise
})

test('a reading that fails during the hold is saved as a failed question reading, the card stays, and Send still answers', async () => {
  const s = await begin({ exec: () => ({ stdout: '', stderr: 'model call failed', code: 1 }) })
  const call = ask(s)
  await waitForCard(s.host)
  await until(() => s.host.entriesOf('priority.reading').length === 1, 'the failed reading')
  expect(s.host.entriesOf('priority.reading')[0]).toMatchObject({ state: 'failed', stop_kind: 'question', toolUseId: ASK_ID })
  expect(cardShown(s.host), 'the card stays').toBe(true)
  await pickOption(s.host, 'session file')
  await pickOption(s.host, 'Unit', ' ')
  await press(s.host, 's')
  const result = await within(1000, call.promise, 'the answered call')
  expect(Object.keys(result.details.answers)).toEqual(QS.map((q) => q.question))
  await until(() => marks(s.host).length > 0, 'the answers on the failed reading')
  expect(marks(s.host).at(-1)).toMatchObject({ n: 1, mark: { answers: result.details.answers } })
})

test('a restore after Send brings the answers back on the mark', async () => {
  const s = await begin()
  const call = ask(s)
  await waitForCard(s.host)
  await until(() => s.host.entriesOf('priority.reading').length === 1, 'the reading to land')
  await pickOption(s.host, 'JSONL file')
  await pickOption(s.host, 'Unit', ' ')
  await press(s.host, 's')
  const result = await within(1000, call.promise, 'the answered call')
  await until(() => marks(s.host).length > 0, 'the mark entry')
  const { restore } = await load('draft_sending/session_marks.ts')
  expect((restore(s.host.ctx) as { marks: Record<number, { answers?: unknown }> }).marks[1]?.answers).toEqual(result.details.answers)
})

// ---- who may hold --------------------------------------------------------------------------------

test('with the reader off the call opens the dialogs: no overlay, no priority read, no question file, and the answers reach the call', async () => {
  const s = await begin({ on: false })
  scriptSelect(s.rec, ['session file', 'Unit', 'Done'])
  const result = await within(1000, ask(s, { id: 'toolu_off' }).promise, 'the dialog call')
  expect(s.host.overlays, 'no pane').toEqual([])
  expect(s.host.execCalls, 'no reading').toEqual([])
  expect(existsSync(askFile('toolu_off')), 'no question file').toBe(false)
  expect(s.host.selects.length).toBeGreaterThan(0)
  expect(result.details.answers).toEqual({ [QS[0]?.question as string]: 'session file', [QS[1]?.question as string]: 'Unit' })
})

test('a call from another session id is a subagent call: the dialogs open, and the pane and the reader stay out of it', async () => {
  const s = await begin()
  const panes = s.host.overlays.length
  scriptSelect(s.rec, ['JSONL file', 'Lint', 'Done'])
  const result = await within(1000, ask(s, { id: 'toolu_sub', ctx: ctxOf(s.host, { id: 'S-sub-9' }) }).promise, 'the subagent call')
  expect(s.host.overlays.length, 'no new pane').toBe(panes)
  expect(s.host.execCalls, 'no reading').toEqual([])
  expect(existsSync(askFile('toolu_sub')), 'no question file').toBe(false)
  expect(cardShown(s.host)).toBe(false)
  expect(result.details.answers).toEqual({ [QS[0]?.question as string]: 'JSONL file', [QS[1]?.question as string]: 'Lint' })
})

test('after a session start on another session, the main loop is that session: its call holds, and a call of the first session is a subagent call', async () => {
  const s = await begin()
  const second = ctxOf(s.host, { id: 'S-pi-2' })
  const start = s.host.handlers.get('session_start')?.[0]
  await start?.({ type: 'session_start', reason: 'resume' }, second)
  scriptSelect(s.rec, ['session file', 'Unit', 'Done'])
  await within(1000, ask(s, { id: 'toolu_first', ctx: s.host.ctx }).promise, 'the call of the first session')
  expect(cardShown(s.host), 'the first session is no longer the main loop').toBe(false)
  const held = ask(s, { id: 'toolu_second', ctx: second })
  await waitForCard(s.host)
  await press(s.host, 'd')
  const result = await within(1000, held.promise, 'the declined call')
  expect(result.details.response).toBe(DECLINED)
})

test('a call with no UI is an error result: no pane, no reading, no dialog', async () => {
  const s = await begin()
  const panes = s.host.overlays.length
  const outcome = await settled(ask(s, { id: 'toolu_headless', ctx: ctxOf(s.host, { hasUI: false }) }))
  expect(isErrorResult(outcome)).toBe(true)
  expect(s.host.overlays.length).toBe(panes)
  expect(s.host.execCalls).toEqual([])
  expect(s.host.selects).toEqual([])
})

test('settings that are missing open the dialogs and read nothing', async () => {
  const s = await begin({ settings: null })
  scriptSelect(s.rec, ['session file', 'Unit', 'Done'])
  const result = await within(1000, ask(s, { id: 'toolu_nosettings' }).promise, 'the dialog call')
  expect(s.host.execCalls).toEqual([])
  expect(existsSync(askFile('toolu_nosettings'))).toBe(false)
  expect(s.host.selects.length).toBeGreaterThan(0)
  expect(result.details.answers[QS[0]?.question as string]).toBe('session file')
})

test('when the host gives no overlay the hold fails: the dialogs open, the reading still runs, and its short line goes to the notify band when it lands', async () => {
  const s = await begin({ handle: 'none' })
  scriptSelect(s.rec, ['session file', 'Unit', 'Done'])
  const result = await within(2000, ask(s).promise, 'the call after a failed hold')
  expect(s.host.selects.length, 'the dialogs opened').toBeGreaterThan(0)
  expect(result.details.answers[QS[0]?.question as string]).toBe('session file')
  await until(() => s.host.execCalls.length === 1, 'the question reading')
  expect(s.host.execCalls[0]?.args).toContain('--open-question')
  await until(() => s.host.entriesOf('priority.reading').length === 1, 'the reading to land')
  await until(() => widgetLines(s.host, BAND).some((l) => l.includes('#1')), 'the short line in the notify band')
})
