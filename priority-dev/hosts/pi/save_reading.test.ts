// Slice 12: session_marks.ts writes a stored reading as one `priority.reading` entry (epic-E6-design: saveReading(pi, r) is pi.appendEntry('priority.reading', r)).
// Marks and the restore at session_start belong to slice 13 and are tested in its own files.
import { expect, test } from 'vitest'
import { load, makeHost } from './test_support/fake_pi'
import { reading } from './test_support/pane_support'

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
