// pending_record.ts: a stop is pending from its enqueue until its reading is saved. The record sits in the store port,
// which a reload keeps. The store keys stay as they are: `pending:<sessionId>:<at>`.
import { expect, test } from 'vitest'
import { AT, SETTINGS, doneReading, failedReading, fakePorts, gatedReadStop, job, memoryStore, pendingKeys, until } from '../test_support/fake_ports'
import { needModule } from '../test_support/need_module'

const records = () => needModule('queue_reader/pending_record', () => import('./pending_record'))
const queueModule = () => needModule('queue_reader/reader_queue', () => import('./reader_queue'))

const LOST = 'Lost to a reload of the mod. The next stop reads again.'

test('markPending stores the session, the time, and the repo of the stop under pending:<session>:<at>', async () => {
  const { markPending } = await records()
  const store = memoryStore()
  await markPending(store.port, job({ lastMessage: 'long text', transcript: '/t.jsonl' }))
  expect([...store.data.keys()]).toEqual([`pending:S1:${AT(1)}`])
  expect(store.data.get(`pending:S1:${AT(1)}`), 'only the three fields a lost reading needs').toEqual({ sessionId: 'S1', at: AT(1), repo: '/work/app' })
})

test('clearPending removes the record of one stop and leaves the others', async () => {
  const { markPending, clearPending } = await records()
  const store = memoryStore()
  await markPending(store.port, job({ at: AT(1) }))
  await markPending(store.port, job({ at: AT(2) }))
  await clearPending(store.port, 'S1', AT(1))
  expect(pendingKeys(store.data)).toEqual([`pending:S1:${AT(2)}`])
})

test('a store that refuses markPending or clearPending does not throw', async () => {
  const { markPending, clearPending } = await records()
  const store = memoryStore({ rejectSet: () => true, rejectDelete: () => true })
  await expect(markPending(store.port, job())).resolves.toBeUndefined()
  await expect(clearPending(store.port, 'S1', AT(1))).resolves.toBeUndefined()
})

test('listPending gives only the pending records, and no records when the store has no key list', async () => {
  const { markPending, listPending } = await records()
  const store = memoryStore()
  await markPending(store.port, job({ at: AT(1) }))
  await markPending(store.port, job({ sessionId: 'S2', at: AT(2) }))
  await store.port.set('readings:S1', [{ n: 1 }])
  await store.port.set('marks:S1', {})
  const listed = await listPending(store.port)
  expect(listed.map((s: { sessionId: string; at: string }) => `${s.sessionId}:${s.at}`).sort()).toEqual([`S1:${AT(1)}`, `S2:${AT(2)}`])
  expect(await listPending(memoryStore({ keysFail: true }).port), 'a store with no key list gives none').toEqual([])
})

test('lostReadings gives a failed reading for each pending stop of this session, and none for another session', async () => {
  const { markPending, lostReadings } = await records()
  const store = memoryStore()
  await markPending(store.port, job({ at: AT(1), repo: '/work/a' }))
  await markPending(store.port, job({ at: AT(2), repo: '/work/b' }))
  await markPending(store.port, job({ sessionId: 'OTHER', at: AT(3) }))
  // `sessionId` is the fourth argument: the core has no session of its own (see the suggestions of the RED report).
  const lost = await lostReadings(store.port, SETTINGS, true, 'S1')
  expect(lost.map((r: { at: string }) => r.at).sort()).toEqual([AT(1), AT(2)])
  expect(lost.find((r: { at: string }) => r.at === AT(1))).toEqual({ sessionId: 'S1', at: AT(1), repo: '/work/a', program: SETTINGS.program, brief: 'no-digest', state: 'failed', error: LOST, ms: 0 })
  expect(pendingKeys(store.data), 'the reader clears each record when it saves the reading').toContain(`pending:OTHER:${AT(3)}`)
})

test('with the switch off, lostReadings clears the records of this session and gives none', async () => {
  const { markPending, lostReadings } = await records()
  const store = memoryStore()
  await markPending(store.port, job({ at: AT(1) }))
  await markPending(store.port, job({ sessionId: 'OTHER', at: AT(2) }))
  expect(await lostReadings(store.port, SETTINGS, false, 'S1')).toEqual([])
  expect(pendingKeys(store.data), 'only the record of another session stays').toEqual([`pending:OTHER:${AT(2)}`])
})

test('the record exists before readStop starts, and it is gone after the reading is saved', async () => {
  const { createReaderQueue } = await queueModule()
  const { ports, store } = fakePorts()
  const gated = gatedReadStop()
  const queue = createReaderQueue({ ports, settings: SETTINGS, readStop: gated.readStop, isOn: async () => true, onEvent: () => undefined })
  await queue.enqueue(job())
  await until(() => gated.log.length === 1, 'readStop started')
  expect(gated.seen[0]?.keys, 'the record is in the store when readStop starts').toContain(`pending:S1:${AT(1)}`)
  gated.release(0)
  await until(() => !queue.isBusy(), 'the queue is idle')
  expect(pendingKeys(store.data)).toEqual([])
  const writes = store.ops
  expect(writes.indexOf('set:readings:S1'), 'the reading is stored').toBeGreaterThan(-1)
  expect(writes.indexOf(`delete:pending:S1:${AT(1)}`), 'the record is cleared only after the reading is stored').toBeGreaterThan(writes.indexOf('set:readings:S1'))
})

test('a store that refuses the pending record does not stop the reading', async () => {
  const { createReaderQueue } = await queueModule()
  const store = memoryStore({ rejectSet: (key) => key.startsWith('pending:'), rejectDelete: (key) => key.startsWith('pending:') })
  const { ports } = fakePorts(store)
  const queue = createReaderQueue({ ports, settings: SETTINGS, readStop: async (j: { sessionId: string; at: string; repo: string }) => doneReading(j), isOn: async () => true, onEvent: () => undefined })
  await queue.enqueue(job())
  await until(() => Array.isArray(store.data.get('readings:S1')), 'the reading is stored')
  expect((store.data.get('readings:S1') as { n: number }[])[0]?.n).toBe(1)
})

test('a store that refuses the reading leaves the stop pending, and the queue is idle again', async () => {
  const { createReaderQueue } = await queueModule()
  const store = memoryStore({ rejectSet: (key) => key.startsWith('readings:') })
  const { ports } = fakePorts(store)
  const queue = createReaderQueue({ ports, settings: SETTINGS, readStop: async (j: { sessionId: string; at: string; repo: string }) => doneReading(j), isOn: async () => true, onEvent: () => undefined })
  await queue.enqueue(job())
  await until(() => !queue.isBusy() && store.ops.length > 0, 'the queue ended its run')
  expect(pendingKeys(store.data), 'a failed write leaves the stop pending for the next start').toEqual([`pending:S1:${AT(1)}`])
  expect(store.data.has('readings:S1')).toBe(false)
})

test('a pending stop of a queue that is gone comes back as a failed reading in a new queue', async () => {
  const { createReaderQueue } = await queueModule()
  const { lostReadings } = await records()
  const { ports, store } = fakePorts()
  const never = async () => new Promise<object>(() => undefined)
  const old = createReaderQueue({ ports, settings: SETTINGS, readStop: never, isOn: async () => true, onEvent: () => undefined })
  await old.enqueue(job({ at: AT(1) }))
  await old.enqueue(job({ at: AT(2) }))
  await until(() => old.isBusy(), 'the old queue is reading')
  // The module values of the old run are gone after a reload. The store port is what survives.
  const lost = await lostReadings(store.port, SETTINGS, true, 'S1')
  expect(lost.map((r: { at: string }) => r.at).sort()).toEqual([AT(1), AT(2)])
  expect(lost.every((r: { state: string; error: string }) => r.state === 'failed' && r.error === LOST)).toBe(true)
})
