// card_view.ts: cardView(reading, act, mark, live) gives the card of the golden readings, and the draft text of its selection.
// A file added to core/golden_readings adds a case here, with no edit of this test.
import { expect, test } from 'vitest'
import { goldenFiles } from '../test_support/golden_files'
import { needModule } from '../test_support/need_module'

const view = () => needModule('cards_generation/card_view', () => import('./card_view'))
const draft = () => needModule('cards_generation/draft_text', () => import('./draft_text'))

const goldens = await goldenFiles()

test('the golden set holds one file for each case of the program design', () => {
  expect(goldens.map((g) => g.name)).toEqual(['abstain', 'failed', 'no-digest', 'notify-only', 'question-stop', 'score-unproven', 'turn-end'])
})

for (const g of goldens) {
  test(`golden ${g.name}: cardView gives the expected card`, async () => {
    const { cardView } = await view()
    expect(cardView(g.reading as any, g.act as any, g.mark ?? undefined, g.live)).toEqual(g.expected.card)
  })

  test(`golden ${g.name}: draftOf gives the expected draft`, async () => {
    const { draftOf } = await draft()
    expect(draftOf(g.reading.result?.steps ?? [], g.act.steps, g.act.picks, g.act.other)).toEqual(g.expected.draft)
  })
}

const byName = (name: string) => {
  const found = goldens.find((g) => g.name === name)
  if (!found) throw new Error(`golden file ${name} is missing`)
  return found
}

test('an old card is not live: no step is selected or sendable, and it has no draft and no Send or Edit key', async () => {
  const { cardView } = await view()
  const g = byName('turn-end')
  const old = cardView(g.reading as any, g.act as any, g.mark ?? undefined, false)
  expect(old.steps.map((s) => [s.selected, s.sendable])).toEqual([[false, false], [false, false], [false, false]])
  expect(old.draft).toBeNull()
  expect(old.keys.map((k) => k.key)).toEqual(['r', 'w', 'm'])
  expect(old.steps.map((s) => s.no), 'the numbers do not depend on live').toEqual([1, 2, 3])
})

test('a mark with the verdict wrong gives the label Wrong ✓ and leaves Right as it was', async () => {
  const { cardView } = await view()
  const g = byName('score-unproven')
  const keys = cardView(g.reading as any, g.act as any, { verdict: 'wrong', note: '', at: '2026-11-20T05:00:00.000Z' }, true).keys
  expect(keys.find((k) => k.key === 'w')?.label).toBe('Wrong ✓')
  expect(keys.find((k) => k.key === 'r')?.label).toBe('Right')
})

test('score_holds true and a missing score_holds give no tag, and false gives the tag', async () => {
  const { cardView } = await view()
  const g = byName('score-unproven')
  const tag = (holds: boolean | undefined) => {
    const reading = { ...g.reading }
    if (holds === undefined) delete reading.score_holds
    else reading.score_holds = holds
    return cardView(reading as any, g.act as any, undefined, true).head.scoreTag
  }
  expect(tag(true)).toBeNull()
  expect(tag(undefined)).toBeNull()
  expect(tag(false)).toBe('score unproven')
})

test('cardView keeps at as the ISO string, so the card does not depend on the time zone', async () => {
  const { cardView } = await view()
  const g = byName('turn-end')
  expect(cardView(g.reading as any, g.act as any, undefined, true).at).toBe('2026-11-20T03:14:00.000Z')
})

test('cardView leaves its input as it was', async () => {
  const { cardView } = await view()
  const g = byName('turn-end')
  const before = JSON.stringify([g.reading, g.act, g.mark])
  cardView(g.reading as any, g.act as any, g.mark ?? undefined, true)
  expect(JSON.stringify([g.reading, g.act, g.mark])).toBe(before)
})
