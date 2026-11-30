// load_golden.ts gives every golden reading file of its folder, and its folder is checked here too.
// The loader is synchronous, with one static import for each file: a host test may import no json and read no file.
import { expect, test } from 'vitest'
import { goldenFiles, goldenNames } from '../test_support/golden_files'
import { needModule } from '../test_support/need_module'

const loader = () => needModule('golden_readings/load_golden', () => import('./load_golden'))

test('loadGolden gives one case for each golden file of the folder, named by the file', async () => {
  const { loadGolden } = await loader()
  const loaded = loadGolden()
  expect(Array.isArray(loaded), 'loadGolden is synchronous').toBe(true)
  expect([...loaded].sort((a: any, b: any) => a.name.localeCompare(b.name))).toEqual(await goldenFiles())
  expect(loaded.map((g: any) => g.name).sort(), 'a file added to the folder is also listed in the loader').toEqual(goldenNames())
})

test('every golden file holds a reading, its selection, its mark, a live flag, and the expected card and draft', async () => {
  for (const g of await goldenFiles()) {
    expect(Object.keys(g).sort(), g.name).toEqual(['act', 'expected', 'live', 'mark', 'name', 'reading'])
    expect(Object.keys(g.expected).sort(), g.name).toEqual(['card', 'draft'])
    expect(g.expected.card.n, g.name).toBe(g.reading.n)
    expect(g.act.n, `${g.name}: the selection belongs to the reading`).toBe(g.reading.n)
  }
})

test('the files cover a turn end, a question, an abstain, a notify-only reading, a failure, an unproven score, and no digest', async () => {
  const by = Object.fromEntries((await goldenFiles()).map((g) => [g.name, g.reading]))
  expect(Object.keys(by).sort()).toEqual(['abstain', 'failed', 'no-digest', 'notify-only', 'question-stop', 'score-unproven', 'turn-end'])
  expect(by['turn-end'].result.steps.map((s: any) => s.kind)).toEqual(['reply', 'continue_until', 'ask_human'])
  expect(by['question-stop'].stop_kind).toBe('question')
  expect(by['abstain'].result.abstain).not.toBeNull()
  expect(by['notify-only'].result.steps.every((s: any) => s.kind === 'notify')).toBe(true)
  expect(by['failed'].state).toBe('failed')
  expect(by['score-unproven'].score_holds).toBe(false)
  expect(by['no-digest'].brief).toBe('no-digest')
})
