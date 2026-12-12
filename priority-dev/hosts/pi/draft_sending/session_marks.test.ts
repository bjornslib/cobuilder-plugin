// Slice 13: readings and marks live in the session file as custom entries and follow the branch (epic-E6-design, "Types & Signatures", "Reload", Risk 3; IxD 5.3, 7.5).
// session_marks.ts: saveReading and saveMark append `priority.reading` and `priority.mark` entries, and restore(ctx) rebuilds both from ctx.sessionManager.getBranch().
// The package calls restore at session_start (and in OMP at session_branch and session_tree), then fails a reading that a reload cut off (core lostReadings).
import { expect, test } from 'vitest'
import { load, makeHost, readingAnswer, settle, stopAndRead, until } from '../test_support/fake_pi'
import type { Host } from '../test_support/fake_pi'
import { reading } from '../test_support/pane_support'
import { boot, entry, instrument, lines, marks, press, start, text, withReading } from '../test_support/act_support'
import type { Entry } from '../test_support/act_support'

type Restored = { readings: Record<string, any>[]; marks: Record<number, Record<string, any>> }

async function marksModule() {
  const mod = await load('draft_sending/session_marks.ts')
  for (const name of ['saveReading', 'saveMark', 'restore']) expect(typeof mod[name], `session_marks.ts exports ${name}`).toBe('function')
  return mod as {
    saveReading(pi: unknown, r: unknown): void
    saveMark(pi: unknown, sessionId: string, n: number, m: unknown): void
    restore(ctx: unknown): Restored
  }
}

const mark = (verdict: 'right' | 'wrong' | null, note = '', at = '2026-11-20T05:00:00.000Z') => ({ verdict, note, at })
const markEntry = (n: number, m: ReturnType<typeof mark>, sessionId = 'S-pi-1') => entry('priority.mark', { sessionId, n, mark: m })

test('saveMark appends one priority.mark entry with the session id, the number, and the mark', async () => {
  const { saveMark } = await marksModule()
  const host = makeHost()
  const m = { ...mark('right', 'ok'), sent: { how: 'submit', steps: [0], text: 'Go.', at: '2026-11-20T05:01:00.000Z' } }
  saveMark(host.pi, 'S-pi-1', 4, m)
  expect(host.entries.length).toBe(1)
  expect(host.entries[0]?.customType).toBe('priority.mark')
  expect(host.entries[0]?.data).toEqual({ sessionId: 'S-pi-1', n: 4, mark: m })
})

test('saveReading and saveMark entries come back from restore through getBranch: the same readings in order and the marks by number', async () => {
  const { saveReading, saveMark, restore } = await marksModule()
  const host = makeHost()
  const [r1, r2, r3] = [reading(1), reading(2), reading(3, { state: 'failed', error: 'boom', result: undefined })]
  saveReading(host.pi, r1)
  saveReading(host.pi, r2)
  saveMark(host.pi, 'S-pi-1', 1, mark('right', 'good'))
  saveReading(host.pi, r3)
  saveMark(host.pi, 'S-pi-1', 3, mark('wrong'))
  const back = restore(host.ctx)
  expect(back.readings).toEqual([r1, r2, r3])
  expect(back.marks).toEqual({ 1: mark('right', 'good'), 3: mark('wrong') })
})

test('restore keeps the last mark entry for a reading, and ignores entries that are not priority readings or marks', async () => {
  const { restore } = await marksModule()
  const host = makeHost()
  host.entries.push(
    entry('priority.reading', reading(1)),
    markEntry(1, mark('right', 'first', '2026-11-20T05:00:00.000Z')),
    entry('other.extension', { n: 9 }),
    { type: 'message', customType: undefined, data: undefined, id: 'M1' } as unknown as Entry,
    markEntry(1, mark('wrong', 'second', '2026-11-20T05:05:00.000Z')),
  )
  const back = restore(host.ctx)
  expect(back.readings.map((r) => r.n)).toEqual([1])
  expect(back.marks).toEqual({ 1: mark('wrong', 'second', '2026-11-20T05:05:00.000Z') })
})

test('restore of a branch with no priority entries gives nothing', async () => {
  const { restore } = await marksModule()
  const host = makeHost()
  expect(restore(host.ctx)).toEqual({ readings: [], marks: {} })
})

test('an entry on another branch does not appear: restore reads only the branch of getBranch', async () => {
  const { restore } = await marksModule()
  const host = makeHost()
  const mine = [entry('priority.reading', reading(1)), markEntry(1, mark('right'))]
  const elsewhere = [entry('priority.reading', reading(2)), markEntry(2, mark('wrong'))]
  host.entries.push(...mine, ...elsewhere)
  host.ctx.sessionManager.getBranch = () => mine
  const back = restore(host.ctx)
  expect(back.readings.map((r) => r.n)).toEqual([1])
  expect(Object.keys(back.marks)).toEqual(['1'])
})

// The package: session_start rebuilds the pane from the branch.

const BRANCH_A = (): Entry[] => [entry('priority.reading', reading(1)), entry('priority.reading', reading(2)), markEntry(1, mark('right'))]
const BRANCH_B = (): Entry[] => [entry('priority.reading', reading(1, { digest: { ran: 'Other branch.', result: 'Other.', open_items: [] } }))]

const stripAnsi = (line: string) => line.replace(/\x1b\[[0-9;]*m/g, '')
const historyRow = (host: Host, n: number) => lines(host).map(stripAnsi).find((l) => new RegExp(`#${n} \\d\\d:\\d\\d`).test(l))?.replace(/[│\s]+$/, '')

test('the package listens to session_start', async () => {
  const { host } = await start()
  expect(host.handlers.has('session_start')).toBe(true)
})

test('after session_start the pane shows the readings and the marks of the branch, and the next reading continues the numbering', async () => {
  const { host } = await start({ entries: BRANCH_A() })
  await host.fire('session_start', { reason: 'startup' })
  await host.runCommand('priority-pane')
  await until(() => host.live() !== undefined, 'the pane')
  expect(lines(host)[0], 'the header counts the restored readings').toContain('2 readings')
  expect(text(host), 'the newest restored reading is the card').toContain('Step text of reading 2.')
  expect(historyRow(host, 1), 'the History row of reading 1 holds its restored verdict').toMatch(/✓$/)
  await host.runCommand('priority-on')
  await stopAndRead(host, 'L9')
  expect(host.entriesOf('priority.reading').at(-1)?.n, 'the new reading is number 3').toBe(3)
  await settle()
  expect(lines(host)[0]).toContain('3 readings')
})

test('a restored mark takes a new verdict through a new entry, and a restore after it keeps the new verdict', async () => {
  const { host } = await start({ entries: BRANCH_A() })
  await host.fire('session_start', { reason: 'startup' })
  await host.runCommand('priority-pane')
  await press(host, 'h', '\r', 'w')
  const saved = marks(host).at(-1)
  expect(saved, 'a new priority.mark entry').toMatchObject({ n: 1, mark: { verdict: 'wrong' } })
  const { restore } = await marksModule()
  expect(restore(host.ctx).marks[1]?.verdict, 'the last entry wins').toBe('wrong')
})

test('a later session_start with another branch replaces the readings and the marks of the pane', async () => {
  const { host } = await start({ entries: BRANCH_A() })
  await host.fire('session_start', { reason: 'startup' })
  await host.runCommand('priority-pane')
  expect(lines(host)[0]).toContain('2 readings')
  const other = BRANCH_B()
  host.ctx.sessionManager.getBranch = () => other
  await host.fire('session_start', { reason: 'resume' })
  await settle()
  expect(lines(host)[0], 'one reading on the other branch').toContain('1 reading')
  expect(lines(host)[0].includes('2 readings')).toBe(false)
  expect(text(host), 'the card of the other branch').toContain('Other branch.')
  expect(text(host).includes('History'), 'no older reading, no History').toBe(false)
})

// A reload: a stop that was pending when the host reloaded gets a failed reading at the next session_start (core lostReadings, IxD 5.1).
// The pending record lives in the session file as a `priority.pending` entry (epic-E6-design, Risk 3), so the new package instance finds it.

const sessionFileOf = (host: Host): Entry[] => host.entries.map((e) => ({ ...e }))

test('a stop that was pending at a reload gets a failed reading at session_start, saved on the branch with the next number', async () => {
  const gate = Promise.withResolvers<void>()
  const first = await start({ exec: async () => { await gate.promise; return readingAnswer() } })
  await first.host.runCommand('priority-on')
  first.host.setLeaf('L1')
  await first.host.fire('agent_settled', { aborted: false })
  await until(() => first.host.entries.some((e) => e.customType === 'priority.pending'), 'the pending record in the session file')

  // The host reloads: a new package instance on the same session file, with the reader on again.
  const second = await start({ entries: sessionFileOf(first.host) })
  await second.host.runCommand('priority-on')
  await second.host.fire('session_start', { reason: 'reload' })
  await until(() => second.host.entriesOf('priority.reading').length === 1, 'a reading for the lost stop')
  const lost = second.host.entriesOf('priority.reading')[0]
  expect(lost).toMatchObject({ n: 1, sessionId: 'S-pi-1', state: 'failed' })
  expect(typeof lost.error, 'the card says why').toBe('string')
  expect(lost.error.length).toBeGreaterThan(0)
  expect(second.host.execCalls.filter((c) => c.args.includes('read')), 'the lost stop is not read again').toEqual([])
  gate.resolve()
  await settle()
})

test('a stop that was read to the end leaves no pending record: a reload fails nothing', async () => {
  const first = await withReading()
  await settle()
  const second = await start({ entries: sessionFileOf(first.host) })
  await second.host.runCommand('priority-on')
  await second.host.fire('session_start', { reason: 'reload' })
  await settle()
  expect(second.host.entriesOf('priority.reading').length, 'only the reading that was already there').toBe(1)
  expect(second.host.entriesOf('priority.reading')[0]?.state).toBe('done')
})

test('a reload with the reader off clears the pending record and gives no failed reading', async () => {
  const gate = Promise.withResolvers<void>()
  const first = await start({ exec: async () => { await gate.promise; return readingAnswer() } })
  await first.host.runCommand('priority-on')
  first.host.setLeaf('L1')
  await first.host.fire('agent_settled', { aborted: false })
  await until(() => first.host.entries.some((e) => e.customType === 'priority.pending'), 'the pending record')
  const second = await start({ entries: sessionFileOf(first.host) })
  await second.host.fire('session_start', { reason: 'reload' })
  await settle()
  expect(second.host.entriesOf('priority.reading'), 'the reader is off: a skipped stop is not lost').toEqual([])
  gate.resolve()
  await settle()
})

// OMP restores at session_branch and session_tree too, and a move on the tree shows the marks of the branch that the person is on.

for (const event of ['session_branch', 'session_tree']) {
  test(`in OMP, ${event} rebuilds the readings and the marks from the branch that the person moved to`, async () => {
    Object.defineProperty(process.versions, 'bun', { value: '1.3.0', configurable: true, enumerable: true })
    try {
      const host = makeHost({ handle: 'omp-modal' })
      instrument(host)
      host.entries.push(...BRANCH_A())
      await boot(host)
      expect(host.handlers.has(event), `${event} has a handler`).toBe(true)
      await host.fire('session_start', { reason: 'startup' })
      await host.runCommand('priority-pane')
      expect(lines(host)[0]).toContain('2 readings')
      expect(historyRow(host, 1)).toMatch(/✓$/)
      const moved = BRANCH_B()
      host.ctx.sessionManager.getBranch = () => moved
      await host.fire(event, {})
      await settle()
      expect(lines(host)[0], 'the branch has one reading').toContain('1 reading')
      expect(text(host)).toContain('Other branch.')
      expect(lines(host).map(stripAnsi).join('\n').includes('✓'), 'the mark of the other branch is not shown').toBe(false)
    } finally {
      delete (process.versions as Record<string, unknown>).bun
    }
  })
}

// Slice 12: session_marks.ts writes a stored reading as one `priority.reading` entry (epic-E6-design: saveReading(pi, r) is pi.appendEntry('priority.reading', r)).
// Marks and the restore at session_start belong to slice 13 and are tested above.
test('saveReading appends exactly one priority.reading entry that holds the reading', async () => {
  const mod = await load('draft_sending/session_marks.ts')
  expect(typeof mod.saveReading, 'session_marks.ts exports saveReading').toBe('function')
  const host = makeHost()
  const r = reading(4)
  mod.saveReading(host.pi, r)
  expect(host.entries.length).toBe(1)
  expect(host.entries[0]?.customType).toBe('priority.reading')
  expect(host.entries[0]?.data).toEqual(r)
})
