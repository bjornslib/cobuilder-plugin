// Slice 12: the package entry (index.ts) wires the commands, the shortcut, the stop events, and the pane (epic-E6-design, "Slice 12 detail"; IxD 4.1, 5.1, 7.3, 8.4).
// The fake host is Pi 1.6 unless a test says OMP: its overlay handle has no focus(), and its alt+p belongs to the task-model picker (probe-record.md).
import { afterEach, expect, test, vi } from 'vitest'
import { readingAnswer, settle, startPackage, stopAndRead, until } from './test_support/fake_pi'
import { FRAMES, FRAME_MS, flat, inner } from './test_support/pane_support'

const ESC = '\x1b'
afterEach(() => { vi.useRealTimers() })

const drawn = (host: Awaited<ReturnType<typeof startPackage>>) => (host.live()?.component.render(60) ?? []) as string[]

test('the package registers the three commands, the alt+p shortcut, and both stop events', async () => {
  const host = await startPackage()
  for (const name of ['priority-on', 'priority-off', 'priority-pane']) expect(host.commands.has(name), `/${name}`).toBe(true)
  expect(host.shortcuts.has('alt+p'), 'alt+p in Pi, which keeps it free').toBe(true)
  for (const event of ['agent_settled', 'session_stop']) expect(host.handlers.has(event), event).toBe(true)
})

test('/priority-on opens one right-anchored, non-capturing overlay without the focus, drawing the empty on state', async () => {
  const host = await startPackage()
  await host.runCommand('priority-on')
  expect(host.overlays.length).toBe(1)
  expect(host.overlays[0]?.options.overlay).toBe(true)
  expect(host.overlays[0]?.options.overlayOptions).toMatchObject({ anchor: 'right-center', nonCapturing: true })
  expect(host.overlays[0]?.focusCount, 'the editor keeps the focus (IxD 2.3, amended in slice 24)').toBe(0)
  const lines = drawn(host)
  expect(inner(lines[0] ?? '')).toContain('● on')
  expect(inner(lines[0] ?? '')).toContain('0 readings')
})

test('/priority-pane with the reader off opens the pane in the off state, and the reader stays off', async () => {
  const host = await startPackage()
  await host.runCommand('priority-pane')
  expect(host.overlays.length).toBe(1)
  expect(inner(drawn(host)[0] ?? '')).toContain('○ off')
  host.setLeaf('L1')
  await host.fire('agent_settled', { aborted: false })
  await settle()
  expect(host.execCalls, 'opening the pane does not switch the reader on').toEqual([])
})

test('alt+p focuses the open pane through the handle, and opens no second pane', async () => {
  const host = await startPackage()
  await host.runCommand('priority-on')
  await host.pressShortcut('alt+p')
  host.live()?.component.handleInput(ESC)
  expect(host.overlays[0]?.unfocusCount, 'esc gave the focus back').toBe(1)
  await host.pressShortcut('alt+p')
  expect(host.overlays.length, 'one reader pane per session').toBe(1)
  expect(host.overlays[0]?.focusCount, 'alt+p called focus() on the handle').toBe(2)
})

test('esc twice hides the pane, and alt+p brings it back focused', async () => {
  const host = await startPackage()
  await host.runCommand('priority-on')
  host.live()?.component.handleInput(ESC)
  host.live()?.component.handleInput(ESC)
  const first = host.overlays[0]
  expect(first?.hideCount === 1 || first?.hiddenCalls.at(-1) === true, 'the second esc hides the overlay').toBe(true)
  expect(host.live(), 'no live overlay while hidden').toBeUndefined()
  await host.pressShortcut('alt+p')
  expect(host.live(), 'a live overlay again').toBeDefined()
})

test('in OMP, where the handle has no focus(), /priority-on and alt+p do not throw and the pane draws', async () => {
  const host = await startPackage({ handle: 'omp' })
  await host.runCommand('priority-on')
  await host.pressShortcut('alt+p')
  expect(host.live(), 'the overlay is open').toBeDefined()
  expect(inner(drawn(host)[0] ?? '')).toContain('● on')
})

test('a saved reading draws its card in the open pane, and the focus does not move', async () => {
  const host = await startPackage()
  await host.runCommand('priority-on')
  const overlay = host.overlays[0]
  const before = overlay?.renderRequests ?? 0
  await stopAndRead(host, 'L1')
  await until(() => (overlay?.renderRequests ?? 0) > before, 'a redraw request')
  const text = flat(drawn(host))
  expect(text).toContain('#1')
  expect(text).toContain('Waits for your answer')
  expect(text).toContain('score unproven')
  expect(inner(drawn(host)[0] ?? '')).toContain('1 reading')
  expect(host.overlays.length, 'no second overlay').toBe(1)
  expect(overlay?.focusCount, 'a new reading never steals the focus').toBe(0)
})

test('the running indicator advances once each 120 ms while a reading runs, redraws each time, and stops when the reading is saved', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const gate = Promise.withResolvers<void>()
  const host = await startPackage({ exec: async () => { await gate.promise; return readingAnswer() } })
  await host.runCommand('priority-on')
  host.setLeaf('L1')
  await host.fire('agent_settled', { aborted: false })
  await until(() => FRAMES.some((f) => inner(drawn(host)[0] ?? '').includes(f)), 'an indicator frame in the header')
  const frameOf = () => FRAMES.findIndex((f) => inner(drawn(host)[0] ?? '').includes(f))
  const first = frameOf()
  const overlay = host.overlays[0]
  for (const step of [1, 2, 3]) {
    const requests = overlay?.renderRequests ?? 0
    vi.advanceTimersByTime(FRAME_MS)
    expect(frameOf(), `frame after ${step} period(s)`).toBe((first + step) % FRAMES.length)
    expect(overlay?.renderRequests, 'each frame asks the host for a redraw').toBeGreaterThan(requests)
  }
  gate.resolve()
  await until(() => host.entriesOf('priority.reading').length === 1, 'the saved reading')
  await settle()
  expect(FRAMES.some((f) => inner(drawn(host)[0] ?? '').includes(f)), 'no indicator after the reading is saved').toBe(false)
  const requests = overlay?.renderRequests ?? 0
  vi.advanceTimersByTime(FRAME_MS * 10)
  expect(overlay?.renderRequests, 'the timer is cancelled').toBe(requests)
})

test('with no overlay handle (RPC mode) a saved reading puts its summary line in the notify band, and /priority-pane opens one select menu', async () => {
  const host = await startPackage({ handle: 'none' })
  await host.runCommand('priority-on')
  await stopAndRead(host, 'L1')
  await until(() => host.widgets.some((w) => w.key === 'priority-notify'), 'the notify band')
  const band = host.widgets.filter((w) => w.key === 'priority-notify').at(-1)
  expect(Array.isArray(band?.content) ? (band?.content as string[]).join(' ') : '').toContain('#1')
  const before = host.selects.length
  await host.runCommand('priority-pane')
  expect(host.selects.length - before, '/priority-pane calls ctx.ui.select once').toBe(1)
})
