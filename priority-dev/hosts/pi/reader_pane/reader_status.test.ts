// Slice 12: reader_status.ts sets the status line under the key "priority-reader" (IxD 3.2, 6.3; epic-E6-design Risk 2).
// The running text is not in IxD 3.2, so a test checks the key, the reading number, and the word running, not a full sentence.
// The notify band and the toast arrive in slice 13.
import { expect, test } from 'vitest'
import { load, makeHost } from '../test_support/fake_pi'
import { reading } from '../test_support/pane_support'

const KEY = 'priority-reader'

async function status() {
  const mod = await load('reader_pane/reader_status.ts')
  expect(typeof mod.statusText, 'reader_status.ts exports statusText').toBe('function')
  expect(typeof mod.applyReading, 'reader_status.ts exports applyReading').toBe('function')
  return mod as { statusText(event: unknown, r: unknown): string | undefined; applyReading(ctx: unknown, r: unknown, paneOpen: boolean): void }
}

const needsYou = (n: number) => reading(n, { result: { status: 'waiting_answer', needs_human: true, priority: 'P1', steps: [], abstain: null } })
const failed = (n: number) => reading(n, { state: 'failed', error: 'model call failed', result: undefined })

test('a running event gives a text with the word running', async () => {
  const { statusText } = await status()
  expect(statusText({ kind: 'running', sessionId: 'S-pi-1' }, undefined)).toMatch(/running/i)
})

test('a saved done reading gives its number, and the words needs you only when it needs the person', async () => {
  const { statusText } = await status()
  const calm = statusText({ kind: 'saved', sessionId: 'S-pi-1', reading: reading(2) }, reading(2)) ?? ''
  expect(calm).toContain('#2')
  expect(calm).not.toContain('needs you')
  expect(calm).not.toContain('failed')
  const asks = statusText({ kind: 'saved', sessionId: 'S-pi-1', reading: needsYou(5) }, needsYou(5)) ?? ''
  expect(asks).toContain('#5')
  expect(asks).toContain('needs you')
})

test('a saved failed reading gives its number and the word failed', async () => {
  const { statusText } = await status()
  const text = statusText({ kind: 'saved', sessionId: 'S-pi-1', reading: failed(6) }, failed(6)) ?? ''
  expect(text).toContain('#6')
  expect(text).toContain('failed')
  expect(text).not.toContain('needs you')
})

test.each([
  ['done', reading(3), ['#3'], ['needs you', 'failed']],
  ['needs you', needsYou(4), ['#4', 'needs you'], ['failed']],
  ['failed', failed(7), ['#7', 'failed'], ['needs you']],
])('applyReading sets the status line key for a %s reading', async (_name, r, has, hasNot) => {
  const { applyReading } = await status()
  const host = makeHost()
  applyReading(host.ctx, r, false)
  const set = host.statuses.filter((s) => s.key === KEY).at(-1)
  expect(set, 'a setStatus call with the key priority-reader').toBeDefined()
  for (const word of has) expect(set?.text).toContain(word)
  for (const word of hasNot) expect(set?.text).not.toContain(word)
  expect(host.statuses.every((s) => s.key === KEY), 'no other status key').toBe(true)
})
