// Slice 12: every file of core/golden_readings renders in the pane at widths 36, 60, and 100, with no line wider than the width.
// A file added to the golden folder adds a case here with no edit of this test. The card rows themselves are checked in reader_pane.test.ts.
import { expect, test } from 'vitest'
import { load } from './test_support/fake_pi'
import { STATE, goldens, modelOf, width } from './test_support/pane_support'

test('the pane sees the golden readings of the core', () => {
  expect(goldens().length).toBeGreaterThanOrEqual(7)
})

for (const g of goldens()) {
  for (const columns of [36, 60, 100]) {
    test(`golden ${g.name} renders at width ${columns} without throwing, and no line is wider`, async () => {
      const mod = await load('reader_pane/reader_pane.ts')
      expect(typeof mod.paneLines, 'reader_pane.ts exports paneLines').toBe('function')
      const lines = mod.paneLines(modelOf(g), STATE, columns) as string[]
      expect(lines.length, 'the pane draws rows').toBeGreaterThan(2)
      expect(lines.filter((l) => width(l) > columns)).toEqual([])
    })
  }
}
