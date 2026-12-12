// Slice 13 in OMP: the selection keys and s/e work inside the modal card, and after s or e the modal closes
// (evidence-live/E6-host-differences.md: the OMP card is a modal that takes every key, opened with alt+shift+r or /priority-pane, and its handle has closed, close(), isFocused() only).
// The package detects OMP by `process.versions.bun` at load, so these tests set that field before the package loads (as omp_surface.test.ts does).
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { settle, stopAndRead } from './test_support/fake_pi'
import { DOWN, ENTER, OMP_KEY, SPACE, TURN_STEPS, draftText, keyRow, lines, marks, press, removeEditor, surface, text, withReading } from './test_support/act_support'

beforeEach(() => {
  Object.defineProperty(process.versions, 'bun', { value: '1.3.0', configurable: true, enumerable: true })
})
afterEach(() => {
  delete (process.versions as Record<string, unknown>).bun
  vi.useRealTimers()
})

const FIRST = draftText(TURN_STEPS, [0])
const openModal = () => withReading({ omp: true })

test('in the OMP modal, digit, arrow, space, and enter keys select steps and picks, and the draft block shows the core draft', async () => {
  const { host } = await openModal()
  await press(host, '1')
  expect(text(host)).toContain('[x] 1.')
  await press(host, DOWN, SPACE)
  expect(text(host), 'down and space select row 2').toContain('[x] 2.')
  await press(host, DOWN, ENTER)
  expect(text(host), 'enter picks the first option of the decide question').toContain('[•] $.store')
  for (const part of draftText(TURN_STEPS, [0, 1, 2], { '2.0': ['$.store'] }).split('\n').filter(Boolean)) expect(text(host)).toContain(part)
  expect(host.overlays.length, 'one modal throughout').toBe(1)
  expect(host.overlays[0]?.closed, 'selection keys do not close it').toBe(false)
})

test('in the OMP modal, r, w, n, and m mark the card, take a note, and fold the summary', async () => {
  const { host, rec } = await openModal()
  rec.answers.push('seen in OMP')
  await press(host, 'r')
  expect(keyRow(host)).toContain('r Right ✓')
  expect(marks(host).at(-1)).toMatchObject({ sessionId: 'S-pi-1', n: 1, mark: { verdict: 'right' } })
  await press(host, 'w', 'n')
  expect(marks(host).at(-1)).toMatchObject({ n: 1, mark: { verdict: 'wrong', note: 'seen in OMP' } })
  expect(text(host)).toContain('seen in OMP')
  await press(host, 'm')
  expect(keyRow(host)).toContain('m Show summary')
  expect(host.overlays[0]?.closed, 'none of these keys closes the modal').toBe(false)
})

test('in the OMP modal, o on a decide option opens the input dialog and types the answer under Other', async () => {
  const { host, rec } = await openModal()
  rec.answers.push('per session')
  await press(host, DOWN, DOWN, 'o')
  expect(rec.inputs.length).toBe(1)
  expect(text(host)).toContain('Other: per session')
})

test('in the OMP modal, h then enter opens an older card with marks only', async () => {
  const { host } = await openModal()
  await stopAndRead(host, 'L2', 'session_stop')
  await press(host, 'h', ENTER)
  expect(text(host), 'reading 1').toContain('Ran number 1.')
  expect(text(host).includes('WHAT WILL BE SENT')).toBe(false)
})

test('in OMP, s sends the draft once, saves the sent mark, and closes the modal through close(); the widget goes stale', async () => {
  const { host, rec } = await openModal()
  await press(host, '1')
  expect(text(host)).toContain('[x] 1.')
  expect(surface(host).includes('#2'), 'the widget has no stale row yet').toBe(false)
  await press(host, 's')
  expect(rec.sent.length, 'one sendUserMessage call').toBe(1)
  expect(rec.sent[0]?.[0]).toBe(FIRST)
  expect(marks(host).at(-1)).toMatchObject({ n: 1, mark: { sent: { how: 'submit', steps: [0], text: FIRST } } })
  const overlay = host.overlays[0]
  expect(overlay?.closeCount, 'close() once').toBe(1)
  expect(overlay?.closed).toBe(true)
  expect(host.live(), 'no live modal').toBeUndefined()
  expect(overlay?.unfocusCount + (overlay?.hideCount ?? 0) + (overlay?.hiddenCalls.length ?? 0), 'no handle method that OMP lacks').toBe(0)
  expect(surface(host), 'the widget shows the stale row for the next reading').toContain('#2')
})

test('in OMP, the key opens a fresh modal after s, with an empty selection and the stale row', async () => {
  const { host } = await openModal()
  await press(host, '1', 's')
  await host.pressShortcut(OMP_KEY)
  expect(host.overlays.length, 'a new modal').toBe(2)
  expect(text(host), 'the selection was cleared by the send').toContain('[ ] 1.')
  expect(text(host).includes('[x]')).toBe(false)
  expect(text(host), 'stale until the next reading').toContain('#2')
})

test('in OMP, e puts the draft in the editor, sends nothing, and closes the modal through close()', async () => {
  const { host, rec } = await openModal()
  await press(host, '1', 'e')
  expect(rec.edits, 'setEditorText once, with the draft').toEqual([FIRST])
  expect(rec.sent, 'sendUserMessage zero times').toEqual([])
  const overlay = host.overlays[0]
  expect(overlay?.closeCount, 'close() once, so the person can type in the editor').toBe(1)
  expect(overlay?.closed).toBe(true)
  expect(host.live()).toBeUndefined()
})

test('in OMP, s with nothing selected sends nothing, shows a notice, and keeps the modal open', async () => {
  const { host, rec } = await openModal()
  const before = lines(host).join('\n')
  await press(host, 's')
  expect(lines(host).join('\n'), 'the modal draws a notice').not.toBe(before)
  expect(rec.sent).toEqual([])
  expect(marks(host)).toEqual([])
  expect(host.overlays[0]?.closeCount, 'the modal stays').toBe(0)
  expect(host.live()).toBeDefined()
})

test('in OMP, e with nothing selected, or with no editor, fills nothing and keeps the modal open', async () => {
  const none = await openModal()
  const before = lines(none.host).join('\n')
  await press(none.host, 'e')
  expect(lines(none.host).join('\n'), 'a notice').not.toBe(before)
  expect(none.rec.edits).toEqual([])
  expect(none.host.overlays[0]?.closeCount).toBe(0)

  const bare = await openModal()
  removeEditor(bare.host)
  await press(bare.host, '1')
  const shown = lines(bare.host).join('\n')
  await press(bare.host, 'e')
  expect(lines(bare.host).join('\n'), 'a notice').not.toBe(shown)
  expect(bare.rec.edits).toEqual([])
  expect(bare.rec.sent).toEqual([])
  expect(bare.host.overlays[0]?.closeCount, 'the modal stays open').toBe(0)
})

test('in OMP, the notify band and the toast of a reading show without a modal', async () => {
  const { host } = await withReading({ omp: true, steps: [{ kind: 'reply', text: 'Go.' }, { kind: 'notify', excerpt: 'excerpt-a' }] })
  await settle()
  expect(host.widgets.some((w) => w.key === 'priority-notify' && Array.isArray(w.content) && w.content.some((l) => String(l).includes('excerpt-a'))), 'the notify line in the band').toBe(true)
  expect(host.notices.filter((n) => n.type === 'warning').length, 'one toast for the needs_human reading').toBe(1)
})
