// Slice 12: reader_queue.ts gains `readWithOneCommand`, the ReadStop of the Pi package (03-program-design, "queue_reader/reader_queue.ts").
// It runs `priority read` once through the process port and maps the Reading JSON that the command prints to a stored reading.
// A fake process port answers, so no test calls a model or the real uv. The Claude Code plugin keeps its own two-command ReadStop until slice 21.
import { expect, test } from 'vitest'
import { SETTINGS, fakePorts, fakeProcess, job, ok, until } from '../test_support/fake_ports'
import { needModule } from '../test_support/need_module'

const queueModule = () => needModule('queue_reader/reader_queue', () => import('./reader_queue'))

async function readWith() {
  const mod = await queueModule()
  expect(typeof mod.readWithOneCommand, 'reader_queue.ts exports readWithOneCommand as a function').toBe('function')
  return mod.readWithOneCommand
}

const DIGEST = { ran: 'The agent edited the pane.', result: 'Two tests fail.', open_items: ['Which key?'], decisions: [] }
const STEPS = [{ kind: 'reply', text: 'Run the tests first.' }]

// What `priority read` prints for a turn-end stop (03-program-design, "reading/read_session.py").
const printed = (over: Record<string, unknown> = {}) => ({
  host: 'pi',
  dialect: 'pi',
  score_holds: false,
  session_id: 'S1',
  leaf_id: 'L9',
  stop_kind: 'turn_end',
  brief: 'digest-current',
  digest: DIGEST,
  digest_abstain: null,
  status: 'waiting_answer',
  needs_human: true,
  priority: 'P2',
  steps: STEPS,
  abstain: null,
  ...over,
})

const after = (argv: string[], flag: string) => argv[argv.indexOf(flag) + 1]

test('one process call: uv run priority read <session file> --program <program> --log-dir <dir>, in the priority-dev folder', async () => {
  const readWithOneCommand = await readWith()
  const run = fakeProcess([ok(printed())])
  const { ports } = fakePorts(undefined, run)
  await readWithOneCommand(job({ transcript: '/home/me/.pi/sessions/S1.jsonl' }), ports, SETTINGS)
  expect(run.calls.length, 'one command per stop: no digest call and no interpret call').toBe(1)
  const { argv, o } = run.calls[0] as (typeof run.calls)[number]
  expect(argv.slice(0, 5)).toEqual(['uv', 'run', 'priority', 'read', '/home/me/.pi/sessions/S1.jsonl'])
  expect(after(argv, '--program'), 'the program of the settings').toBe(SETTINGS.program)
  expect(argv, 'a log dir is named').toContain('--log-dir')
  expect(String(after(argv, '--log-dir')).length, 'the log dir value is not empty').toBeGreaterThan(0)
  expect(argv, 'a turn-end stop has no question file').not.toContain('--open-question')
  expect(o.cwd).toBe(SETTINGS.priority_dev_dir)
  expect(o.timeoutMs, 'one attempt of the settings timeout').toBe(SETTINGS.timeout_seconds * 1000)
})

test('a held question adds --open-question with the question file', async () => {
  const readWithOneCommand = await readWith()
  const run = fakeProcess([ok(printed({ stop_kind: 'question' }))])
  const { ports } = fakePorts(undefined, run)
  const question = { toolUseId: 'toolu_1', file: '/tmp/q-1.json', questions: [{ question: 'Which database?', options: [{ label: 'Postgres' }] }] }
  await readWithOneCommand(job({ question }), ports, SETTINGS)
  const argv = (run.calls[0] as (typeof run.calls)[number]).argv
  expect(after(argv, '--open-question')).toBe('/tmp/q-1.json')
})

test('a printed Reading becomes a done reading with the stop, the result, the digest, and the host fields', async () => {
  const readWithOneCommand = await readWith()
  const { ports } = fakePorts(undefined, fakeProcess([ok(printed())]))
  const stop = job({ sessionId: 'S1', repo: '/work/app' })
  const reading = (await readWithOneCommand(stop, ports, SETTINGS)) as Record<string, any>
  expect(reading.sessionId).toBe(stop.sessionId)
  expect(reading.at).toBe(stop.at)
  expect(reading.repo).toBe(stop.repo)
  expect(reading.program).toBe(SETTINGS.program)
  expect(reading.state).toBe('done')
  expect(reading.brief).toBe('digest-current')
  expect(reading.result).toEqual({ status: 'waiting_answer', needs_human: true, priority: 'P2', steps: STEPS, abstain: null })
  expect(reading.digest).toEqual(DIGEST)
  expect(reading.digestAbstain, 'a digest has no digest abstain').toBeUndefined()
  expect([reading.host, reading.dialect, reading.score_holds], 'host, dialect, and score_holds pass through').toEqual(['pi', 'pi', false])
  expect(reading.stop_kind).toBe('turn_end')
  expect(typeof reading.ms).toBe('number')
  expect(reading, 'the stored number belongs to the queue').not.toHaveProperty('n')
})

test('a digest abstain gives digestAbstain and no digest, and the brief name passes through', async () => {
  const readWithOneCommand = await readWith()
  const abstain = { reason: 'model_error', detail: 'timeout' }
  const { ports } = fakePorts(undefined, fakeProcess([ok(printed({ brief: 'digest-previous', digest: null, digest_abstain: abstain }))]))
  const reading = (await readWithOneCommand(job(), ports, SETTINGS)) as Record<string, any>
  expect(reading.state).toBe('done')
  expect(reading.brief).toBe('digest-previous')
  expect(reading.digestAbstain).toEqual(abstain)
  expect(reading.digest).toBeUndefined()
})

test('an abstained reading (exit 0) stays a done reading with its abstain in the result', async () => {
  const readWithOneCommand = await readWith()
  const abstain = { reason: 'brief_too_large', detail: '412000 characters' }
  const { ports } = fakePorts(undefined, fakeProcess([ok(printed({ status: null, needs_human: null, priority: null, steps: [], abstain }))]))
  const reading = (await readWithOneCommand(job(), ports, SETTINGS)) as Record<string, any>
  expect(reading.state).toBe('done')
  expect(reading.result.abstain).toEqual(abstain)
  expect(reading.result.steps).toEqual([])
})

test('a held question job gives a question reading with its questions and tool call id', async () => {
  const readWithOneCommand = await readWith()
  const { ports } = fakePorts(undefined, fakeProcess([ok(printed({ stop_kind: 'question' }))]))
  const question = { toolUseId: 'toolu_7', file: '/tmp/q-7.json', questions: [{ question: 'Which database?', options: [{ label: 'Postgres' }, { label: 'SQLite' }] }] }
  const reading = (await readWithOneCommand(job({ question }), ports, SETTINGS)) as Record<string, any>
  expect(reading.stop_kind).toBe('question')
  expect(reading.questions).toEqual(question.questions)
  expect(reading.toolUseId).toBe('toolu_7')
})

test('a command that exits non-zero gives a failed reading with the last stderr line, and no result', async () => {
  const readWithOneCommand = await readWith()
  const { ports } = fakePorts(undefined, fakeProcess([{ exitCode: 1, stdout: '', stderr: 'warming up\nbad session file: /x.jsonl\n' }]))
  const stop = job()
  const reading = (await readWithOneCommand(stop, ports, SETTINGS)) as Record<string, any>
  expect(reading.state).toBe('failed')
  expect(reading.error).toContain('bad session file: /x.jsonl')
  expect(reading.result).toBeUndefined()
  expect([reading.sessionId, reading.at, reading.repo], 'a failed reading still names its stop').toEqual([stop.sessionId, stop.at, stop.repo])
})

test('a process that throws, and output that is not JSON, each give a failed reading and never reject', async () => {
  const readWithOneCommand = await readWith()
  const thrown = fakePorts(undefined, fakeProcess([new Error('spawn uv ENOENT')]))
  const reading = (await readWithOneCommand(job(), thrown.ports, SETTINGS)) as Record<string, any>
  expect(reading.state).toBe('failed')
  expect(reading.error).toContain('spawn uv ENOENT')
  const garbled = fakePorts(undefined, fakeProcess([{ exitCode: 0, stdout: 'not json at all' }]))
  const second = (await readWithOneCommand(job(), garbled.ports, SETTINGS)) as Record<string, any>
  expect(second.state).toBe('failed')
  expect(String(second.error).length).toBeGreaterThan(0)
})

test('the queue runs readWithOneCommand as its ReadStop: one process call, one saved reading with the next number', async () => {
  const { createReaderQueue, readWithOneCommand } = await queueModule()
  expect(typeof readWithOneCommand).toBe('function')
  const run = fakeProcess([ok(printed())])
  const world = fakePorts(undefined, run)
  const events: { kind: string; reading?: Record<string, any> }[] = []
  const queue = createReaderQueue({ ports: world.ports, settings: SETTINGS, readStop: readWithOneCommand, isOn: async () => true, onEvent: (e: any) => events.push(e) })
  await queue.enqueue(job())
  await until(() => events.some((e) => e.kind === 'saved'), 'saved event')
  expect(run.calls.length).toBe(1)
  const saved = events.find((e) => e.kind === 'saved')?.reading as Record<string, any>
  expect(saved.n).toBe(1)
  expect(saved.state).toBe('done')
})
