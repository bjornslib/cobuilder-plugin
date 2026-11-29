import assert from 'node:assert/strict'
import { rm } from 'node:fs/promises'
import { setImmediate } from 'node:timers/promises'
import { afterEach, beforeEach, test } from 'vitest'
import { loadHoldCall, loadHostProbe, makeFakePi, makeProbeDir, readProbeLines, trackSettlement, until } from './fake_pi'

const QUESTION = { question: 'Continue?', options: [{ label: 'Yes' }, { label: 'No' }] }
let dir: string

beforeEach(async () => {
  dir = await makeProbeDir()
  process.env.HOST_PROBE_DIR = dir
})

afterEach(async () => {
  delete process.env.HOST_PROBE_DIR
  await rm(dir, { recursive: true, force: true })
})

test('pass mode returns undefined and logs one passed question call', async () => {
  const holdCall = await loadHoldCall()
  assert.equal(typeof holdCall, 'function', 'question_hold.ts exports holdCall')

  const outcome = await holdCall({ toolName: 'ask', input: { questions: [QUESTION] } }, 'pass')

  assert.equal(outcome, undefined)
  assert.deepEqual((await readProbeLines()).map((line) => [line.kind, line.event]), [['question', 'passed']])
})

test('off mode returns undefined and writes no log line', async () => {
  const holdCall = await loadHoldCall()

  const outcome = await holdCall({ toolName: 'AskUserQuestion', input: { questions: [QUESTION] } }, 'off')

  assert.equal(outcome, undefined)
  assert.deepEqual(await readProbeLines(), [])
})

test('a non-question call passes in hold mode without opening a pane or logging', async () => {
  const holdCall = await loadHoldCall()

  const outcome = await holdCall({ toolName: 'bash', input: { command: 'true' } }, 'hold')

  assert.equal(outcome, undefined)
  assert.deepEqual(await readProbeLines(), [])
})

test.each(['ask', 'AskUserQuestion'])('%s stays held until the probe answer key, then returns its answer', async (toolName) => {
  const hostProbe = await loadHostProbe()
  const fake = makeFakePi()
  hostProbe(fake.pi)
  await fake.runCommand('hold')

  const pending = fake.fire('tool_call', { toolName, toolCallId: 'call-1', input: { questions: [QUESTION] } }).then((outcomes) => outcomes[0])
  const settled = trackSettlement(pending)
  assert.equal(await until(() => fake.overlays.length === 1), true, 'the held question opens the probe pane')
  await setImmediate()
  assert.equal(settled(), false, 'the tool call is still pending before the answer key')

  fake.overlays[0].component.handleInput('a')
  const outcome = await pending
  assert.ok(outcome && typeof outcome === 'object' && 'result' in outcome, 'the held call resolves to { result }')
  assert.equal(outcome.result, 'a', 'the exact probe answer reaches the caller')

  const questionLines = (await readProbeLines()).filter((line) => line.kind === 'question')
  assert.deepEqual(questionLines.filter((line) => ['caught', 'answered'].includes(line.event)).map((line) => line.event), ['caught', 'answered'])
  const answered = questionLines.find((line) => line.event === 'answered')
  assert.equal(typeof answered?.detail?.elapsedMs, 'number', 'answered carries elapsedMs')
})

test('the registered AskUserQuestion tool can hold its own execute call', async () => {
  const hostProbe = await loadHostProbe()
  const fake = makeFakePi()
  hostProbe(fake.pi)
  await fake.runCommand('hold')

  const pending = fake.executeTool('AskUserQuestion', { questions: [QUESTION] })
  const settled = trackSettlement(pending)
  assert.equal(await until(() => fake.overlays.length === 1), true, 'the question tool opens the probe pane')
  await setImmediate()
  assert.equal(settled(), false, 'execute is pending before the answer key')

  fake.overlays[0].component.handleInput('a')
  const result = await pending
  assert.ok(result && typeof result === 'object' && 'content' in result, 'the tool returns a result with content')
  const content = result.content
  assert.ok(Array.isArray(content), 'tool content is an array')
  const first: unknown = content[0]
  assert.ok(first && typeof first === 'object' && 'type' in first, 'the first content item has a type')
  assert.equal(first.type, 'text', 'the tool returns a Pi text result after the answer')
})

test('a failed hold returns undefined and logs the host-dialog fallback', async () => {
  const hostProbe = await loadHostProbe()
  const fake = makeFakePi()
  hostProbe(fake.pi)
  await fake.runCommand('hold')
  fake.setCustomError(new Error('overlay unavailable'))

  const outcomes = await fake.fire('tool_call', { toolName: 'ask', toolCallId: 'call-2', input: { questions: [QUESTION] } })

  assert.equal(outcomes[0], undefined, 'the failed hold passes to the host dialog')
  const failures = (await readProbeLines()).filter((line) => line.kind === 'question' && ['error', 'cut-off'].includes(line.event))
  assert.equal(failures.length, 1)
  assert.match(JSON.stringify(failures[0].detail), /overlay unavailable/)
})
