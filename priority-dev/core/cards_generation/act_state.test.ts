// act_state.ts: the pure forms of the changes that hooks/act.ts makes to the pane's selection and to a mark.
import { expect, test } from 'vitest'
import { needModule } from '../test_support/need_module'

const state = () => needModule('cards_generation/act_state', () => import('./act_state'))

const act = (over: Record<string, unknown> = {}) => ({ n: 2, steps: [] as number[], picks: {} as Record<string, string[]>, other: {} as Record<string, string>, summaryClosed: false, open: null as number | null, notice: '', ...over })

test('a toggle selects a step, a second toggle clears it, and either one clears the notice', async () => {
  const { actAfter } = await state()
  const on = actAfter(act({ notice: 'Nothing to send yet' }), { kind: 'toggle-step', i: 1 })
  expect(on.steps).toEqual([1])
  expect(on.notice).toBe('')
  expect(actAfter(on, { kind: 'toggle-step', i: 3 }).steps).toEqual([1, 3])
  expect(actAfter(on, { kind: 'toggle-step', i: 1 }).steps).toEqual([])
})

test('a pick on a single-choice question keeps one pick, and it selects its step', async () => {
  const { actAfter } = await state()
  const first = actAfter(act(), { kind: 'pick', key: '2.0', label: '$.store', multi: false })
  expect(first.picks).toEqual({ '2.0': ['$.store'] })
  expect(first.steps).toEqual([2])
  const second = actAfter(first, { kind: 'pick', key: '2.0', label: 'a JSONL file', multi: false })
  expect(second.picks, 'the second pick replaces the first').toEqual({ '2.0': ['a JSONL file'] })
  expect(second.steps, 'the step is selected once').toEqual([2])
})

test('a pick on a multi-choice question adds the label, and a repeated pick removes it', async () => {
  const { actAfter } = await state()
  const one = actAfter(act(), { kind: 'pick', key: '1.1', label: 'A', multi: true })
  const two = actAfter(one, { kind: 'pick', key: '1.1', label: 'B', multi: true })
  expect(two.picks).toEqual({ '1.1': ['A', 'B'] })
  expect(actAfter(two, { kind: 'pick', key: '1.1', label: 'A', multi: true }).picks).toEqual({ '1.1': ['B'] })
  expect(actAfter(one, { kind: 'pick', key: '1.1', label: 'A', multi: false }).picks, 'a repeated pick clears a single choice too').toEqual({ '1.1': [] })
})

test('a pick or an answer keeps the other picks, and an answer selects its step', async () => {
  const { actAfter } = await state()
  const start = act({ steps: [0], picks: { '0.0': ['x'] } })
  const picked = actAfter(start, { kind: 'pick', key: '2.0', label: 'y', multi: false })
  expect(picked.picks).toEqual({ '0.0': ['x'], '2.0': ['y'] })
  expect(picked.steps).toEqual([0, 2])
  const answered = actAfter(start, { kind: 'answer', key: '3.0', text: 'keep it per session' })
  expect(answered.other).toEqual({ '3.0': 'keep it per session' })
  expect(answered.steps).toEqual([0, 3])
})

test('a change returns a new act, keeps the reading number, and leaves its input as it was', async () => {
  const { actAfter } = await state()
  const start = Object.freeze(act({ steps: Object.freeze([0]) as unknown as number[] }))
  const next = actAfter(start, { kind: 'toggle-step', i: 1 })
  expect(next).not.toBe(start)
  expect(next.n).toBe(2)
  expect(start.steps).toEqual([0])
})

test('toggle-summary flips summaryClosed, and open sets the opened card', async () => {
  const { actAfter } = await state()
  const closed = actAfter(act(), { kind: 'toggle-summary' })
  expect(closed.summaryClosed).toBe(true)
  expect(actAfter(closed, { kind: 'toggle-summary' }).summaryClosed).toBe(false)
  expect(actAfter(act(), { kind: 'open', n: 1 }).open).toBe(1)
  expect(actAfter(act({ open: 1 }), { kind: 'open', n: null }).open).toBeNull()
})

test('the act of the newest reading stays as it is', async () => {
  const { actForReading } = await state()
  const current = act({ n: 4, steps: [1], picks: { '1.0': ['a'] }, notice: 'x' })
  expect(actForReading(current, 4)).toEqual(current)
})

test('a newer reading resets the selection and keeps summaryClosed and open', async () => {
  const { actForReading } = await state()
  const old = act({ n: 3, steps: [0, 2], picks: { '2.0': ['a'] }, other: { '2.0': 'b' }, summaryClosed: true, open: 1, notice: 'Nothing to send yet' })
  expect(actForReading(old, 4)).toMatchObject({ steps: [], picks: {}, other: {}, summaryClosed: true, open: 1, notice: '' })
})

test('markAfter starts a mark with no verdict and no note, and sets its time', async () => {
  const { markAfter } = await state()
  expect(markAfter(undefined, { verdict: 'right' }, '2026-11-20T03:20:00.000Z')).toEqual({ verdict: 'right', note: '', at: '2026-11-20T03:20:00.000Z' })
})

test('markAfter keeps the old fields, applies the change, and sets at', async () => {
  const { markAfter } = await state()
  const old = { verdict: 'wrong' as const, note: 'too early', at: '2026-11-20T03:20:00.000Z', sent: { how: 'submit' as const, steps: [0], text: 'Continue.', at: '2026-11-20T03:19:00.000Z' } }
  const next = markAfter(old, { note: 'fine now' }, '2026-11-20T05:00:00.000Z')
  expect(next).toEqual({ ...old, note: 'fine now', at: '2026-11-20T05:00:00.000Z' })
  expect(old.note, 'the old mark is not changed').toBe('too early')
})
