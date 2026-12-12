// Slice 12, OMP retry: OMP 19.3 draws `ctx.ui.custom(c, { overlay: true })` as a modal that takes every key, ignores overlayOptions,
// and gives a handle with closed, close(), and isFocused() only (evidence-live/E6-host-differences.md; epic E6 fact table, row 2).
// So in OMP the live state goes to the widget surface, and the card is a modal that the focus key or /priority-pane opens on demand.
// The package detects OMP by `process.versions.bun` at load, so these tests set that field before the package loads. Pi keeps its overlay (index.test.ts).
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { readingAnswer, settle, startPackage, stopAndRead, until } from './test_support/fake_pi'
import type { Host } from './test_support/fake_pi'
import { FRAMES, flat, inner } from './test_support/pane_support'

const ESC = '\x1b'
const OMP_KEY = 'alt+shift+r'

beforeEach(() => {
  Object.defineProperty(process.versions, 'bun', { value: '1.3.0', configurable: true, enumerable: true })
})
afterEach(() => {
  delete (process.versions as Record<string, unknown>).bun
  vi.useRealTimers()
})

const startOmp = (o: Parameters<typeof startPackage>[0] = {}) => startPackage({ handle: 'omp-modal', ...o })

type WidgetFactory = (tui: { requestRender(): void }, theme: { fg(c: string, t: string): string; bold(t: string): string }) => { render(width: number): string[] }

// The text on the widget surface now: the newest content of each widget key, as plain text. A content of undefined removes the widget.
function surface(host: Host): string {
  const latest = new Map<string, unknown>()
  for (const w of host.widgets) latest.set(w.key, w.content)
  const lines = [...latest.values()].flatMap((content): string[] => {
    if (Array.isArray(content)) return content.map(String)
    if (typeof content !== 'function') return []
    const factory: WidgetFactory = content as WidgetFactory // a widget factory of the host: its shape is the Pi widget contract
    return factory({ requestRender: () => undefined }, { fg: (_c, t) => t, bold: (t) => t }).render(80)
  })
  return flat(lines)
}

const modal = (host: Host) => (host.live()?.component.render(60) ?? []) as string[]

test('in OMP the package registers alt+shift+r for the focus key, not alt+p or alt+shift+p, and keeps the commands and both stop events', async () => {
  const host = await startOmp()
  expect(host.shortcuts.has(OMP_KEY), 'alt+shift+r in OMP').toBe(true)
  expect(host.shortcuts.has('alt+p'), 'alt+p belongs to the OMP task-model picker').toBe(false)
  expect(host.shortcuts.has('alt+shift+p'), 'alt+shift+p belongs to the OMP plan-mode toggle, which drops a clashing shortcut').toBe(false)
  for (const name of ['priority-on', 'priority-off', 'priority-pane']) expect(host.commands.has(name), `/${name}`).toBe(true)
  for (const event of ['agent_settled', 'session_stop']) expect(host.handlers.has(event), event).toBe(true)
})

test('in OMP, /priority-on opens no modal, takes no keys, and shows the on state through ctx.ui.setWidget', async () => {
  const host = await startOmp()
  await host.runCommand('priority-on')
  expect(host.overlays.length, 'no ctx.ui.custom overlay: it would be a modal that swallows every key').toBe(0)
  expect(host.selects, 'no dialog either').toEqual([])
  const text = surface(host)
  expect(text, 'the widget shows the pane header, on').toContain('● on')
  expect(text).toContain('0 readings')
})

test('in OMP, a running reading shows the indicator in the widget, and a saved reading replaces it with its card, with no modal', async () => {
  const gate = Promise.withResolvers<void>()
  const host = await startOmp({ exec: async () => { await gate.promise; return readingAnswer() } })
  await host.runCommand('priority-on')
  host.setLeaf('L1')
  await host.fire('session_stop', { aborted: false })
  await until(() => surface(host).includes('running…'), 'the running indicator in a widget')
  expect(FRAMES.some((f) => surface(host).includes(f)), 'one spinner frame is drawn').toBe(true)
  gate.resolve()
  await until(() => host.entriesOf('priority.reading').length === 1, 'the saved reading')
  await until(() => surface(host).includes('Waits for your answer'), 'the card words in a widget')
  const text = surface(host)
  expect(text).toContain('#1')
  expect(text).toContain('1 reading')
  expect(text, 'the indicator is gone').not.toContain('running…')
  expect(host.overlays.length, 'no modal for a reading').toBe(0)
})

test('in OMP, /priority-off removes the on state from the widget surface', async () => {
  const host = await startOmp()
  await host.runCommand('priority-on')
  await host.runCommand('priority-off')
  expect(surface(host), 'the widget no longer says on').not.toContain('● on')
  expect(host.overlays.length).toBe(0)
})

test('in OMP, the focus key opens the card as one modal overlay and does not throw on the handle', async () => {
  const host = await startOmp()
  await host.runCommand('priority-on')
  await host.pressShortcut(OMP_KEY)
  expect(host.overlays.length).toBe(1)
  expect(host.overlays[0]?.options.overlay).toBe(true)
  expect(host.live(), 'the modal is open').toBeDefined()
  expect(inner(modal(host)[0] ?? '')).toContain('● on')
  await host.pressShortcut(OMP_KEY)
  expect(host.overlays.length, 'one modal at a time').toBe(1)
})

test('in OMP, /priority-pane opens the card as the modal, not the select menu, even with the reader off', async () => {
  const host = await startOmp()
  await host.runCommand('priority-pane')
  expect(host.overlays.length).toBe(1)
  expect(host.selects, 'no select fallback').toEqual([])
  expect(inner(modal(host)[0] ?? '')).toContain('○ off')
})

test('in OMP, esc in the modal closes it through close(), and calls no handle method that OMP lacks', async () => {
  const host = await startOmp()
  await host.runCommand('priority-on')
  await host.pressShortcut(OMP_KEY)
  const overlay = host.overlays[0]
  expect(() => host.live()?.component.handleInput(ESC), 'esc must not throw handle.unfocus is not a function').not.toThrow()
  expect(overlay?.closeCount, 'esc called close() once').toBe(1)
  expect(overlay?.closed, 'the overlay is closed').toBe(true)
  expect(host.live(), 'no live overlay after esc').toBeUndefined()
  expect(overlay?.unfocusCount + (overlay?.hideCount ?? 0) + (overlay?.hiddenCalls.length ?? 0), 'no unfocus, hide, or setHidden').toBe(0)
})

test('in OMP, after esc the widget keeps the live state, a later reading draws in it with no new modal, and the key opens a fresh modal', async () => {
  const host = await startOmp()
  await host.runCommand('priority-on')
  await host.pressShortcut(OMP_KEY)
  host.live()?.component.handleInput(ESC)
  await settle()
  expect(surface(host), 'the widget still says on').toContain('● on')
  await stopAndRead(host, 'L1', 'session_stop')
  await until(() => surface(host).includes('Waits for your answer'), 'the reading in the widget')
  expect(host.overlays.length, 'a reading never reopens the modal').toBe(1)
  await host.pressShortcut(OMP_KEY)
  expect(host.overlays.length, 'the key opens a new modal').toBe(2)
  expect(flat(modal(host))).toContain('Waits for your answer')
})

test('in OMP, a reading that is saved while the modal is open redraws the modal', async () => {
  const host = await startOmp()
  await host.runCommand('priority-on')
  await host.pressShortcut(OMP_KEY)
  const overlay = host.overlays[0]
  const before = overlay?.renderRequests ?? 0
  await stopAndRead(host, 'L1', 'session_stop')
  await until(() => (overlay?.renderRequests ?? 0) > before, 'a redraw request')
  expect(flat(modal(host))).toContain('#1')
})

test('in OMP, /priority-off closes an open modal through close()', async () => {
  const host = await startOmp()
  await host.runCommand('priority-on')
  await host.pressShortcut(OMP_KEY)
  const overlay = host.overlays[0]
  await host.runCommand('priority-off')
  expect(overlay?.closeCount, 'close() on the handle').toBe(1)
  expect(overlay?.closed).toBe(true)
  expect(host.live()).toBeUndefined()
})
