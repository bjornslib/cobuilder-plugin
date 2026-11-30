// reader_queue.ts: one reading at a time, and only the newest waiting stop. The queue reaches the world through the three ports,
// the switch (`isOn`), and `onEvent`. A fake readStop stands in for the reading, so no test calls a model or the real uv.
import { expect, test } from 'vitest'
import { needModule } from '../test_support/need_module'
import { AT, SETTINGS, doneReading, failedReading, fakePorts, gatedReadStop, job, pendingKeys, settle, until } from '../test_support/fake_ports'

const queueModule = () => needModule('queue_reader/reader_queue', () => import('./reader_queue'))

type Event = { kind: string; sessionId: string; reading?: Record<string, unknown> }

async function build(gated = gatedReadStop(), isOn: () => Promise<boolean> = async () => true) {
  const { createReaderQueue } = await queueModule()
  const events: Event[] = []
  const world = fakePorts()
  const queue = createReaderQueue({ ports: world.ports, settings: SETTINGS, readStop: gated.readStop, isOn, onEvent: (e: Event) => events.push(e) })
  return { queue, events, gated, ports: world.ports, data: world.store.data, ops: world.store.ops }
}

const stored = (data: Map<string, unknown>, session = 'S1') => (data.get(`readings:${session}`) ?? []) as { n: number; at: string; state: string }[]

test('the queue hands the stop, the same ports, and the settings to readStop', async () => {
  const { queue, gated, ports } = await build()
  const stop = job({ question: undefined })
  await queue.enqueue(stop)
  await until(() => gated.seen.length === 1, 'readStop started')
  expect(gated.seen[0]?.job).toEqual(stop)
  expect(gated.seen[0]?.ports).toBe(ports)
  expect(gated.seen[0]?.settings).toBe(SETTINGS)
  gated.release(0)
  await until(() => !queue.isBusy(), 'idle')
})

test('enqueue returns while the reading still runs, and the queue is busy until it ends', async () => {
  const { queue, gated } = await build()
  expect(queue.isBusy()).toBe(false)
  await queue.enqueue(job())
  await until(() => gated.log.length === 1, 'readStop started')
  expect(queue.isBusy()).toBe(true)
  gated.release(0)
  await until(() => !queue.isBusy(), 'idle')
  expect(gated.log).toEqual([`start:${AT(1)}`, `end:${AT(1)}`])
})

test('one reading runs at a time', async () => {
  const { queue, gated, data } = await build()
  await queue.enqueue(job({ at: AT(1) }))
  await until(() => gated.log.length === 1, 'first readStop started')
  await queue.enqueue(job({ at: AT(2) }))
  await settle()
  expect(gated.log, 'the second stop waits while the first runs').toEqual([`start:${AT(1)}`])
  gated.release(0)
  await until(() => gated.log.includes(`start:${AT(2)}`), 'second readStop started')
  expect(gated.log, 'the first ended before the second started').toEqual([`start:${AT(1)}`, `end:${AT(1)}`, `start:${AT(2)}`])
  gated.release(1)
  await until(() => !queue.isBusy(), 'idle')
  expect(stored(data).map((r) => [r.n, r.at])).toEqual([[1, AT(1)], [2, AT(2)]])
})

test('three stops enqueued while one runs give two readings, the first and the newest, and one dropped event', async () => {
  const { queue, gated, events, data } = await build()
  await queue.enqueue(job({ at: AT(1) }))
  await until(() => gated.log.length === 1, 'first readStop started')
  await queue.enqueue(job({ at: AT(2) }))
  expect(pendingKeys(data).sort(), 'both stops are pending while one waits').toEqual([`pending:S1:${AT(1)}`, `pending:S1:${AT(2)}`])
  await queue.enqueue(job({ at: AT(3) }))
  expect(pendingKeys(data).sort(), 'the replaced stop is no longer pending').toEqual([`pending:S1:${AT(1)}`, `pending:S1:${AT(3)}`])
  gated.release(0)
  await until(() => gated.log.includes(`start:${AT(3)}`), 'newest readStop started')
  gated.release(1)
  await until(() => !queue.isBusy(), 'idle')
  expect(gated.log.filter((l) => l.startsWith('start:')), 'the replaced stop never reads').toEqual([`start:${AT(1)}`, `start:${AT(3)}`])
  expect(stored(data).map((r) => r.at)).toEqual([AT(1), AT(3)])
  expect(events.filter((e) => e.kind === 'dropped')).toEqual([{ kind: 'dropped', sessionId: 'S1' }])
  expect(pendingKeys(data)).toEqual([])
})

test('the events of one stop come in the order running, saved, and saved carries the stored reading', async () => {
  const { queue, gated, events, data } = await build()
  await queue.enqueue(job())
  await until(() => gated.log.length === 1, 'readStop started')
  expect(events.map((e) => e.kind), 'running comes before the reading ends').toEqual(['running'])
  gated.release(0)
  await until(() => !queue.isBusy(), 'idle')
  expect(events.map((e) => e.kind)).toEqual(['running', 'saved'])
  expect(events.map((e) => e.sessionId)).toEqual(['S1', 'S1'])
  expect(events[0]?.reading, 'running holds no reading').toBeUndefined()
  expect(events[1]?.reading, 'saved holds the stored reading, with its number').toEqual(stored(data)[0])
  expect(events[1]?.reading?.n).toBe(1)
})

test('each saved reading takes the next number of its own session', async () => {
  const { queue, gated, data } = await build()
  await queue.enqueue(job({ sessionId: 'S1', at: AT(1) }))
  await until(() => gated.log.length === 1, 'first readStop started')
  await queue.enqueue(job({ sessionId: 'S2', at: AT(2) }))
  gated.release(0)
  await until(() => gated.log.length === 3, 'second readStop started')
  gated.release(1)
  await until(() => !queue.isBusy(), 'idle')
  await queue.enqueue(job({ sessionId: 'S1', at: AT(3) }))
  await until(() => gated.log.length === 5, 'third readStop started')
  gated.release(2)
  await until(() => !queue.isBusy(), 'idle again')
  expect(stored(data, 'S1').map((r) => r.n)).toEqual([1, 2])
  expect(stored(data, 'S2').map((r) => r.n)).toEqual([1])
})

test('a switch that reads off skips the stop with a skipped event and clears its pending record', async () => {
  const { queue, gated, events, data } = await build(gatedReadStop(), async () => false)
  await queue.enqueue(job())
  await until(() => events.length > 0 && !queue.isBusy(), 'the stop was skipped')
  expect(gated.log, 'readStop never ran').toEqual([])
  expect(events).toEqual([{ kind: 'skipped', sessionId: 'S1' }])
  expect(pendingKeys(data)).toEqual([])
  expect(data.has('readings:S1')).toBe(false)
})

test('the switch is read when the stop is taken, so a switch turned off while a reading runs skips the waiting stop', async () => {
  let on = true
  const { queue, gated, events, data } = await build(gatedReadStop(), async () => on)
  await queue.enqueue(job({ at: AT(1) }))
  await until(() => gated.log.length === 1, 'first readStop started')
  await queue.enqueue(job({ at: AT(2) }))
  on = false
  gated.release(0)
  await until(() => !queue.isBusy(), 'idle')
  expect(gated.log.filter((l) => l.startsWith('start:'))).toEqual([`start:${AT(1)}`])
  expect(stored(data).map((r) => r.at), 'the running reading still saves').toEqual([AT(1)])
  expect(events.map((e) => e.kind)).toEqual(['running', 'saved', 'skipped'])
  expect(pendingKeys(data)).toEqual([])
})

test('a failed read saves a failed reading, and the next stop still runs', async () => {
  const gated = gatedReadStop((j) => (j.at === AT(1) ? failedReading(j, 'uv: command not found') : doneReading(j)))
  const { queue, events, data } = await build(gated)
  await queue.enqueue(job({ at: AT(1) }))
  await until(() => gated.log.length === 1, 'first readStop started')
  await queue.enqueue(job({ at: AT(2) }))
  gated.release(0)
  await until(() => gated.log.includes(`start:${AT(2)}`), 'second readStop started')
  gated.release(1)
  await until(() => !queue.isBusy(), 'idle')
  const list = stored(data) as { n: number; state: string; error?: string }[]
  expect(list.map((r) => [r.n, r.state])).toEqual([[1, 'failed'], [2, 'done']])
  expect(list[0]?.error).toBe('uv: command not found')
  expect(events.filter((e) => e.kind === 'saved').map((e) => (e.reading as { state: string }).state)).toEqual(['failed', 'done'])
  expect(pendingKeys(data)).toEqual([])
})

test('isQuestionBusy is true only while the running reading is the one of a held question', async () => {
  const { queue, gated } = await build()
  const question = { toolUseId: 'toolu_1', questions: [{ question: 'Which store?', options: [{ label: 'a' }, { label: 'b' }] }], file: '/tmp/q.json' }
  expect(queue.isQuestionBusy()).toBe(false)
  await queue.enqueue(job({ at: AT(1) }))
  await until(() => gated.log.length === 1, 'turn-end readStop started')
  expect(queue.isBusy()).toBe(true)
  expect(queue.isQuestionBusy(), 'a turn-end reading is not a question').toBe(false)
  await queue.enqueue(job({ at: AT(2), question }))
  gated.release(0)
  await until(() => gated.log.includes(`start:${AT(2)}`), 'question readStop started')
  expect(queue.isQuestionBusy(), 'the question reading runs').toBe(true)
  gated.release(1)
  await until(() => !queue.isBusy(), 'idle')
  expect(queue.isQuestionBusy()).toBe(false)
})

test('the queue calls the three ports only, and the store holds only the keys of the reader', async () => {
  const { queue, gated, data, ops } = await build()
  await queue.enqueue(job())
  await until(() => gated.log.length === 1, 'readStop started')
  gated.release(0)
  await until(() => !queue.isBusy(), 'idle')
  expect(ops).toEqual([`set:pending:S1:${AT(1)}`, 'set:readings:S1', `delete:pending:S1:${AT(1)}`])
  expect([...data.keys()]).toEqual(['readings:S1'])
})
