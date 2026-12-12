// Slice 12: a turn end gives one reading, once, and only when the reader is on (epic-E6-design, "Slice 12 reading flow"; IxD 4.1, 5.1, 7.1, 7.2).
// The first block drives createStopReader with a fake queue. The second block runs the whole package on a fake Pi with a fake `uv run priority read`.
import { expect, test } from 'vitest'
import { SESSION_FILE, SETTINGS, load, makeHost, readingAnswer, startPackage, stopAndRead, until, settle } from '../test_support/fake_pi'
import type { ExecCall } from '../test_support/fake_pi'

type Job = Record<string, any>

async function stopReader(on: boolean, seen = new Set<string>()) {
  const mod = await load('stop_reading/stop_reading.ts')
  expect(typeof mod.createStopReader, 'stop_reading.ts exports createStopReader').toBe('function')
  const host = makeHost()
  const jobs: Job[] = []
  const ops: string[] = []
  let isOn = on
  const ports = {
    process: { run: async () => { ops.push('process'); return { exitCode: 0, stdout: '', stderr: '' } } },
    store: { get: async () => undefined, set: async (k: string) => { ops.push(`set:${k}`) }, delete: async (k: string) => { ops.push(`delete:${k}`) }, keys: async () => [] },
    clock: { now: () => 1000, every: () => ({ cancel: () => undefined }) },
  }
  const queue = { enqueue: async (job: Job) => { jobs.push(job) }, isBusy: () => false, isQuestionBusy: () => false }
  const reader = mod.createStopReader({ pi: host.pi, ports, queue, switch: { isOn: () => isOn, set: (v: boolean) => { isOn = v } }, seen })
  return { host, jobs, ops, seen, reader: reader as { onStop(ctx: unknown, event?: Record<string, unknown>): Promise<void> } }
}

test('switch off: a stop runs nothing, writes nothing, takes no key, and sets no status', async () => {
  const { host, jobs, ops, seen, reader } = await stopReader(false)
  await reader.onStop(host.ctx, { aborted: false })
  expect(jobs, 'no job').toEqual([])
  expect(ops, 'no process call and no store write').toEqual([])
  expect(seen.size, 'the dedupe key is not taken').toBe(0)
  expect(host.statuses, 'no status call').toEqual([])
  expect(host.entries, 'no entry').toEqual([])
})

test('switch on: a stop enqueues one job with the session, the leaf, the transcript file, the repo, and an ISO time', async () => {
  const { host, jobs, seen, reader } = await stopReader(true)
  await reader.onStop(host.ctx, { aborted: false })
  expect(jobs.length).toBe(1)
  expect(jobs[0]).toMatchObject({ sessionId: 'S-pi-1', leafId: 'L1', transcript: SESSION_FILE, repo: '/work/app' })
  expect(jobs[0]?.at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/)
  expect(typeof jobs[0]?.lastMessage).toBe('string')
  expect(seen.has('S-pi-1:L1'), 'the dedupe key is session id, a colon, and leaf id').toBe(true)
})

test('two stops with one key give one job, and a stop with a new leaf gives a second', async () => {
  const { host, jobs, reader } = await stopReader(true)
  await reader.onStop(host.ctx, { aborted: false })
  await reader.onStop(host.ctx, { aborted: false })
  expect(jobs.length, 'the same session and leaf is read once').toBe(1)
  host.setLeaf('L2')
  await reader.onStop(host.ctx, { aborted: false })
  expect(jobs.map((j) => j.leafId)).toEqual(['L1', 'L2'])
})

test('a key already in the seen set gives no job', async () => {
  const { host, jobs, reader } = await stopReader(true, new Set(['S-pi-1:L1']))
  await reader.onStop(host.ctx, { aborted: false })
  expect(jobs).toEqual([])
})

test('an aborted turn and a subagent stop give no job', async () => {
  const { host, jobs, reader } = await stopReader(true)
  await reader.onStop(host.ctx, { aborted: true })
  await reader.onStop(host.ctx, { subagent: true })
  expect(jobs).toEqual([])
})

const readCalls = (host: ReturnType<typeof makeHost>): ExecCall[] => host.execCalls.filter((c) => c.args.includes('read'))

test('package, reader off: a turn end runs no process, saves nothing, and sets no status', async () => {
  const host = await startPackage()
  await host.fire('agent_settled', { aborted: false })
  await settle()
  expect(host.execCalls).toEqual([])
  expect(host.entries).toEqual([])
  expect(host.statuses).toEqual([])
})

test('package, reader on: a turn end runs uv run priority read once, in the priority-dev folder, with the session file and the program', async () => {
  const host = await startPackage()
  await host.runCommand('priority-on')
  await stopAndRead(host, 'L1')
  expect(readCalls(host).length, 'one process call').toBe(1)
  const call = readCalls(host)[0] as ExecCall
  expect(call.command).toBe('uv')
  expect(call.args.slice(0, 4)).toEqual(['run', 'priority', 'read', SESSION_FILE])
  expect(call.args[call.args.indexOf('--program') + 1]).toBe(SETTINGS.program)
  expect(call.options.cwd).toBe(SETTINGS.priority_dev_dir)
  expect(call.options.timeout).toBe(SETTINGS.timeout_seconds * 1000)
  expect(host.execCalls.length, 'no other process call').toBe(1)
})

test('package: the reading is saved as exactly one priority.reading entry, number 1, with the fields of the printed Reading', async () => {
  const host = await startPackage()
  await host.runCommand('priority-on')
  await stopAndRead(host, 'L1')
  await settle()
  const saved = host.entriesOf('priority.reading')
  expect(saved.length, 'one entry, not one from the store and one from saveReading').toBe(1)
  expect(saved[0]).toMatchObject({ n: 1, sessionId: 'S-pi-1', state: 'done', host: 'pi', score_holds: false, result: { status: 'waiting_answer', needs_human: true, priority: 'P2' } })
})

test('package: the agent_settled event and the session_stop event of one turn give one reading', async () => {
  const host = await startPackage()
  await host.runCommand('priority-on')
  host.setLeaf('L1')
  await host.fire('agent_settled', { aborted: false })
  await host.fire('session_stop', {})
  await host.fire('agent_settled', { aborted: false })
  await until(() => host.entriesOf('priority.reading').length === 1, 'the first reading')
  await settle()
  expect(readCalls(host).length).toBe(1)
  expect(host.entriesOf('priority.reading').length).toBe(1)
})

test('package: a second turn, with a new leaf, gives a second reading with the next number', async () => {
  const host = await startPackage()
  await host.runCommand('priority-on')
  await stopAndRead(host, 'L1')
  await stopAndRead(host, 'L2', 'session_stop')
  expect(readCalls(host).length).toBe(2)
  expect(host.entriesOf('priority.reading').map((r) => r.n)).toEqual([1, 2])
})

test('package: an aborted turn gives no reading', async () => {
  const host = await startPackage()
  await host.runCommand('priority-on')
  await host.fire('agent_settled', { aborted: true })
  await settle()
  expect(host.execCalls).toEqual([])
  expect(host.entriesOf('priority.reading')).toEqual([])
})

test('package: priority-off stops the reading of later turns', async () => {
  const host = await startPackage()
  await host.runCommand('priority-on')
  await stopAndRead(host, 'L1')
  await host.runCommand('priority-off')
  host.setLeaf('L2')
  await host.fire('agent_settled', { aborted: false })
  await settle()
  expect(readCalls(host).length, 'only the turn before priority-off was read').toBe(1)
})

test('package: a failing command saves a failed reading with the last stderr line, and the status line says failed', async () => {
  const host = await startPackage({ exec: () => ({ stdout: '', stderr: 'warming up\nbad session file: /x.jsonl\n', code: 1 }) })
  await host.runCommand('priority-on')
  await stopAndRead(host, 'L1')
  const [saved] = host.entriesOf('priority.reading')
  expect(saved).toMatchObject({ n: 1, state: 'failed' })
  expect(saved.error).toContain('bad session file: /x.jsonl')
  expect(saved.result).toBeUndefined()
  await until(() => host.statuses.some((s) => s.key === 'priority-reader' && s.text?.includes('failed')), 'a failed status')
})

test('package: a missing settings file runs no process and saves a failed reading that names the settings file', async () => {
  const host = await startPackage({}, null)
  await host.runCommand('priority-on')
  await stopAndRead(host, 'L1')
  expect(host.execCalls, 'no process call').toEqual([])
  const [saved] = host.entriesOf('priority.reading')
  expect(saved.state).toBe('failed')
  expect(saved.error).toContain('settings.json')
  expect(saved.error).toContain('priority_dev_dir')
})

test('package: the status line shows the running state with the reading number, then the done state', async () => {
  const gate = Promise.withResolvers<void>()
  const host = await startPackage({ exec: async () => { await gate.promise; return readingAnswer({ needs_human: false }) } })
  await host.runCommand('priority-on')
  host.setLeaf('L1')
  await host.fire('agent_settled', { aborted: false })
  await until(() => host.statuses.some((s) => s.key === 'priority-reader'), 'a running status')
  const running = host.statuses.filter((s) => s.key === 'priority-reader').at(-1)?.text ?? ''
  expect(running).toMatch(/running/i)
  expect(running).toContain('#1')
  gate.resolve()
  await until(() => host.entriesOf('priority.reading').length === 1, 'the reading')
  await until(() => !/running/i.test(host.statuses.filter((s) => s.key === 'priority-reader').at(-1)?.text ?? 'running'), 'the done status')
  const done = host.statuses.filter((s) => s.key === 'priority-reader').at(-1)?.text ?? ''
  expect(done).toContain('#1')
  expect(done).not.toContain('needs you')
})
