// Slice 16: an OMP question (epic-E7-design, "Slice 16 detail" and Test Plan row 16, dialog-only branch).
// probe-record.md, "Question holds": the OMP built-in `ask` call cannot be held through to the tool. OMP runs its own form and discards the pane's answer.
// So the branch is 'dialog-only': registerOmpAsk registers nothing, an `ask` call opens OMP's own dialog, and the reader adds no card, no queue job,
// no question file, and no store write. A later turn-end stop (session_stop) still reads once. The Pi AskUserQuestion behaviour (slice 15) is not tested here.
// The package detects OMP by `process.versions.bun` at load, so these tests set that field before the package loads. No test reaches a live model.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { load, startPackage, stopAndRead, settle } from './test_support/fake_pi'
import type { Host } from './test_support/fake_pi'
import { DEV, QS, TMP_SETTINGS } from './test_support/question_support'

beforeEach(() => {
  Object.defineProperty(process.versions, 'bun', { value: '1.3.0', configurable: true, enumerable: true })
})
afterEach(() => {
  delete (process.versions as Record<string, unknown>).bun
})

const OMP_ASK = 'ask'
const CALL_ID = 'omp-ask-call-1'
// The events through which a host can show the package an `ask` call. The input shape is the one with questions[] (an HTML-only form has none).
const ASK_EVENTS = ['tool_call', 'tool_execution_start', 'tool_result', 'tool_execution_end'] as const

const startOmp = () => startPackage({ handle: 'omp-modal' }, TMP_SETTINGS)

// The ctx of a subagent: the same fake ctx with another session id.
const subagentCtx = (host: Host) => ({ ...host.ctx, sessionManager: { ...host.ctx.sessionManager, getSessionId: () => 'S-sub-1' } })

// Fires an `ask` call as each event shape would carry it, and gives back whatever the handlers return. A host event with no handler is skipped.
async function fireAsk(host: Host, ctx: unknown = host.ctx, input: unknown = { questions: QS }): Promise<unknown[]> {
  const returned: unknown[] = []
  for (const name of ASK_EVENTS) {
    const event = { type: name, toolName: OMP_ASK, toolCallId: CALL_ID, input, args: input, isError: false, content: [] }
    for (const handler of host.handlers.get(name) ?? []) returned.push(await handler(event, ctx))
  }
  await settle()
  await settle()
  return returned
}

// What the package may have changed on the host: queue calls (exec), panes and dialogs, store writes (session entries), and the widget surface.
const footprint = (host: Host) => ({
  exec: host.execCalls.length,
  overlays: host.overlays.length,
  entries: host.entries.length,
  selects: host.selects.length,
})

const askFileOf = (id: string) => join(DEV, 'reports', 'logs', 'live', 'ask', `${id}.questions.json`)

test('OMP_ASK_BRANCH is dialog-only, the branch that probe-record.md chose', async () => {
  const mod = await load('question_hold/question_hold.ts')
  expect(mod.OMP_ASK_BRANCH).toBe('dialog-only')
})

test('registerOmpAsk is exported, and with dialog-only it touches nothing on pi and nothing on the hold', async () => {
  const mod = await load('question_hold/question_hold.ts')
  expect(typeof mod.registerOmpAsk, 'question_hold.ts exports registerOmpAsk').toBe('function')
  const touched: string[] = []
  const pi = new Proxy({}, { get: (_t, name) => { touched.push(`pi.${String(name)}`); return () => undefined } })
  const hold = new Proxy({}, { get: (_t, name) => { touched.push(`hold.${String(name)}`); return () => undefined } })
  mod.registerOmpAsk(pi, hold, { isOn: () => true, isMainLoop: () => true })
  expect(touched, 'registerOmpAsk registers no hook, no tool, and no command for ask').toEqual([])
})

test('in OMP the package registers no ask tool, so the built-in ask stays in charge', async () => {
  const host = await startOmp()
  expect(host.tools.has(OMP_ASK), 'no tool named ask').toBe(false)
  for (const tool of host.tools.values()) expect(tool.name, 'no tool that shadows ask').not.toBe(OMP_ASK)
})

test('in OMP, with the reader on, an ask call with questions[] changes nothing: no queue call, no pane, no dialog, no question file, no store write', async () => {
  const host = await startOmp()
  await host.runCommand('priority-on')
  const before = footprint(host)
  const marksBefore = host.entriesOf('priority.mark').length
  const readingsBefore = host.entriesOf('priority.reading').length

  const returned = await fireAsk(host)

  expect(host.execCalls.length, 'zero queue calls: no priority read runs for the ask call').toBe(before.exec)
  expect(host.overlays.length, 'zero ui.custom calls: no card and no modal').toBe(before.overlays)
  expect(host.selects.length, 'the package opens no dialog of its own').toBe(before.selects)
  expect(existsSync(askFileOf(CALL_ID)), 'zero question-file writes').toBe(false)
  expect(existsSync(join(DEV, 'reports', 'logs', 'live', 'ask')), 'the ask folder is not even created').toBe(false)
  expect(host.entries.length, 'zero store writes').toBe(before.entries)
  expect(host.entriesOf('priority.mark').length, 'no priority.mark entry').toBe(marksBefore)
  expect(host.entriesOf('priority.reading').length, 'no priority.reading entry').toBe(readingsBefore)
  expect(returned.filter((r) => r !== undefined), 'no handler blocks, changes, or answers the call').toEqual([])
})

test('in OMP, with the reader off, an ask call also changes nothing', async () => {
  const host = await startOmp()
  const before = footprint(host)
  await fireAsk(host)
  expect(footprint(host)).toEqual(before)
  expect(existsSync(askFileOf(CALL_ID)), 'zero question-file writes').toBe(false)
})

test('in OMP, an ask call with no questions[] (an HTML-only form) changes nothing, and so does a subagent call', async () => {
  const host = await startOmp()
  await host.runCommand('priority-on')
  const before = footprint(host)
  await fireAsk(host, host.ctx, { html: '<form></form>' })
  await fireAsk(host, subagentCtx(host))
  expect(footprint(host)).toEqual(before)
  expect(existsSync(askFileOf(CALL_ID)), 'zero question-file writes').toBe(false)
})

test('in OMP, a later turn-end stop (session_stop) after the ask call still reads once', async () => {
  const host = await startOmp()
  await host.runCommand('priority-on')
  await fireAsk(host)
  const execBefore = host.execCalls.length
  const readingsBefore = host.entriesOf('priority.reading').length

  await stopAndRead(host, 'L2', 'session_stop')
  await settle()

  expect(host.execCalls.length - execBefore, 'one priority read for the turn-end stop').toBe(1)
  expect(host.entriesOf('priority.reading').length - readingsBefore, 'one priority.reading entry').toBe(1)
  expect(existsSync(askFileOf(CALL_ID)), 'the stop never writes a question file for the ask call').toBe(false)
})
