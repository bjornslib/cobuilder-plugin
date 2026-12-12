// Slice 12: the pane component (render, esc, PgUp, PgDn, scroll, focus) and the overlay open call (epic-E6-design, "Types & Signatures"; IxD 4.1, 6.1, 7.3, 8.1, 11.3).
// Pi hands the component raw key data: esc is "\x1b", PgUp is "\x1b[5~", and PgDn is "\x1b[6~". Selection keys belong to slice 13 and are not tested here.
import { expect, test } from 'vitest'
import { load, makeHost, within } from '../test_support/fake_pi'
import type { HandleMode } from '../test_support/fake_pi'
import { emptyModel, goldens, modelOf, reading } from '../test_support/pane_support'

const ESC = '\x1b'
const PGUP = '\x1b[5~'
const PGDN = '\x1b[6~'

type Pane = { component: Record<string, any>; state: Record<string, any> }

async function makePane(model: Record<string, unknown> = emptyModel()) {
  const mod = await load('reader_pane/reader_pane.ts')
  expect(typeof mod.createReaderPane, 'reader_pane.ts exports createReaderPane').toBe('function')
  const calls: string[] = []
  const actions = new Proxy({}, { get: (_target, name) => (..._args: unknown[]) => { calls.push(String(name)); return Promise.resolve() } })
  const pane = mod.createReaderPane({ model: () => model, actions, columns: () => 60 }) as Pane
  return { mod, pane, calls }
}

// A model with many readings, so the body is longer than a screen.
const longModel = () => {
  const g = goldens().find((c) => c.name === 'turn-end') as ReturnType<typeof goldens>[number]
  const readings = Array.from({ length: 40 }, (_, i) => reading(i + 1))
  return modelOf(g, { readings, marks: {}, act: { ...g.act, n: 40, steps: [] }, nextN: 41 })
}

test('the pane state starts unfocused, visible, and scrolled to the top', async () => {
  const { pane } = await makePane()
  expect(pane.state).toMatchObject({ scrollOffset: 0, focused: false, visible: true })
})

test('the component draws paneLines of the current model, and it captures viewport input', async () => {
  const { mod, pane } = await makePane(longModel())
  const c = pane.component
  expect(c.capturesViewportInput).toBe(true)
  for (const name of ['render', 'handleInput', 'invalidate', 'visible']) expect(typeof c[name], `component.${name}`).toBe('function')
  expect(c.render(60)).toEqual(mod.paneLines(longModel(), { ...pane.state }, 60))
  expect(() => c.invalidate()).not.toThrow()
  expect(c.visible()).toBe(true)
  pane.state.visible = false
  expect(c.visible(), 'visible() follows the pane state').toBe(false)
})

test('esc on a focused pane unfocuses it and does not hide it', async () => {
  const { pane, calls } = await makePane()
  pane.state.focused = true
  pane.component.handleInput(ESC)
  expect(calls).toEqual(['unfocus'])
})

test('esc on an open but unfocused pane hides it', async () => {
  const { pane, calls } = await makePane()
  pane.state.focused = false
  pane.component.handleInput(ESC)
  expect(calls).toEqual(['hide'])
})

test('PgDn scrolls the body and PgUp scrolls it back, never below the top, and the fixed top stays', async () => {
  const { mod, pane } = await makePane(longModel())
  pane.state.focused = true
  const top = mod.paneLines(longModel(), { ...pane.state }, 60)
  pane.component.handleInput(PGUP)
  expect(pane.state.scrollOffset, 'PgUp at the top stays at the top').toBe(0)
  pane.component.handleInput(PGDN)
  expect(pane.state.scrollOffset, 'PgDn moves the body').toBeGreaterThan(0)
  const moved = pane.component.render(60) as string[]
  expect(moved.slice(0, 2), 'the header and the key row never scroll').toEqual(top.slice(0, 2))
  expect(moved.slice(2).join('\n'), 'the body moved').not.toBe(top.slice(2).join('\n'))
  pane.component.handleInput(PGUP)
  expect(pane.state.scrollOffset).toBe(0)
  expect(pane.component.render(60)).toEqual(top)
})

async function opened(mode: HandleMode, focus: boolean) {
  const { mod, pane } = await makePane(emptyModel())
  const host = makeHost({ handle: mode })
  const handle = await within(1000, mod.openPane(host.ctx, pane, focus) as Promise<Record<string, any> | null>, 'openPane (it resolves with the handle, not when the pane closes)')
  return { host, handle, pane }
}

test('openPane draws the pane as a right-anchored, non-capturing overlay and gives back the handle', async () => {
  const { host, handle } = await opened('pi', true)
  const overlay = host.overlays[0]
  expect(host.overlays.length, 'one overlay').toBe(1)
  expect(overlay?.options.overlay).toBe(true)
  expect(overlay?.options.overlayOptions).toMatchObject({ anchor: 'right-center', nonCapturing: true })
  expect(handle, 'the handle of the host').not.toBeNull()
  expect(overlay?.component.render(60), 'the overlay component draws the pane').toEqual(expect.arrayContaining([expect.any(String)]))
})

test('openPane with focus true calls the focus of a Pi handle once, and with focus false never', async () => {
  expect((await opened('pi', true)).host.overlays[0]?.focusCount).toBe(1)
  expect((await opened('pi', false)).host.overlays[0]?.focusCount).toBe(0)
})

test('openPane in OMP, whose handle has no focus(), does not throw and still gives the handle', async () => {
  const { host, handle } = await opened('omp', true)
  expect(handle, 'a handle without focus() is still a handle').not.toBeNull()
  expect(host.overlays.length).toBe(1)
})

test('openPane gives null when the host gives no handle (RPC mode)', async () => {
  const { handle } = await opened('none', true)
  expect(handle).toBeNull()
})

test('showFallback puts the summary line of the newest reading in the notify band and opens one select menu', async () => {
  const g = goldens().find((c) => c.name === 'turn-end') as ReturnType<typeof goldens>[number]
  const mod = await load('reader_pane/reader_pane.ts')
  expect(typeof mod.showFallback, 'reader_pane.ts exports showFallback').toBe('function')
  const host = makeHost({ handle: 'none' })
  await within(1000, mod.showFallback(host.ctx, modelOf(g)) as Promise<void>, 'showFallback')
  const band = host.widgets.filter((w) => w.key === 'priority-notify').at(-1)
  expect(band, 'a notify band widget').toBeDefined()
  expect(Array.isArray(band?.content) ? (band?.content as string[]).join(' ') : '', 'the summary line names the reading').toContain(`#${g.reading.n}`)
  expect(host.selects.length, 'one select call').toBe(1)
  expect(host.selects[0]?.options.length, 'the menu has items').toBeGreaterThan(0)
})
