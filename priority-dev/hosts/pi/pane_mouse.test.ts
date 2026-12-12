// Slice 25: a left press focuses the pane, the pane follows the `focused` property that Pi sets, and the bottom border names the one move that applies
// (epic-E6-design, "Slice 25 detail"; IxD rows "Left mouse press on the pane" and "Focus hint in the bottom border").
// Pi 1.8.0 (fullscreen TUI mode) calls component.handleMouse(event) and moves the keyboard focus when the answer is `{ focus: true }`.
// Pi also sets component.focused on every focus change. The fake host does neither, so each test plays the part of Pi.
// The hint strings are fixed by the IxD row, so the tests assert them. They assert no other wording.
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { settle, startPackage, stopAndRead } from './test_support/fake_pi'
import type { Host } from './test_support/fake_pi'
import { OMP_KEY, TURN_STEPS, lines, marks, start, widgetLines } from './test_support/act_support'
import { ask, begin, cardShown, waitForCard } from './test_support/question_support'
import { inner, plain, width } from './test_support/pane_support'

const FOCUS_KEY = 'alt+p'
const HINT_UNFOCUSED = 'alt+p or click: focus'
const HINT_FOCUSED = 'esc: back to editor'
const HINT_WIDGET = 'alt+shift+r: open card'
const HINT_MODAL = 'esc: close'

type MouseEvent = { type: string; button: string; x: number; y: number; screenX: number; screenY: number; width: number; height: number; shift: boolean; alt: boolean; ctrl: boolean; wheelDelta?: number; clickCount?: number }

// The full event of pi-tui 1.8.0: x and y are local to the component, screenX and screenY are on the screen.
const event = (type: string, button: string, over: Partial<MouseEvent> = {}): MouseEvent => ({
  type, button, x: 10, y: 6, screenX: 70, screenY: 8, width: 60, height: 20, shift: false, alt: false, ctrl: false, ...over,
})

beforeEach(() => {
  delete (process.versions as Record<string, unknown>).bun
})
afterEach(() => {
  delete (process.versions as Record<string, unknown>).bun
  vi.useRealTimers()
})

// A reader that is on, with one saved reading whose steps give selectable rows. The pane is open and the editor has the focus.
async function onWithReading() {
  const { host } = await start({ steps: TURN_STEPS })
  await host.runCommand('priority-on')
  await stopAndRead(host, 'L1')
  return host
}

const component = (host: Host) => {
  const live = host.live()
  expect(live, 'the pane is open').toBeDefined()
  return live?.component
}
const cursorLines = (host: Host) => lines(host).map(inner).filter((l) => l.startsWith('› '))
const lastLine = (host: Host, w = 60) => (component(host).render(w) as string[]).at(-1) ?? ''
const mouse = (host: Host, e: MouseEvent) => {
  const c = component(host)
  expect(typeof c.handleMouse, 'the pane component has a handleMouse method').toBe('function')
  return c.handleMouse?.(e)
}

// ---- a left press focuses the pane

test('a left press on the open, unfocused pane answers { focus: true }, so Pi moves the keyboard focus to the pane', async () => {
  const host = await onWithReading()
  expect(cursorLines(host), 'the pane starts unfocused').toEqual([])
  expect(mouse(host, event('press', 'left'))).toEqual({ focus: true })
})

test('after a left press the pane reads as focused: the focused property is true and the focused row draws its cursor', async () => {
  const host = await onWithReading()
  mouse(host, event('press', 'left'))
  expect(component(host).focused, 'the focused property').toBe(true)
  expect(cursorLines(host).length, 'the focused row draws the cursor').toBe(1)
})

test('a left press picks no row: the cursor rests on the row that alt+p gives, wherever the press lands, and nothing is marked', async () => {
  const viaKey = await onWithReading()
  await viaKey.pressShortcut(FOCUS_KEY)
  const expected = cursorLines(viaKey)
  expect(expected.length, 'alt+p draws one cursor row').toBe(1)

  const viaMouse = await onWithReading()
  mouse(viaMouse, event('press', 'left', { x: 20, y: 14, screenX: 80, screenY: 16 }))
  expect(cursorLines(viaMouse), 'the same row as alt+p, not the row under the press').toEqual(expected)
  expect(marks(viaMouse), 'the press marks nothing').toEqual([])
  expect(viaMouse.overlays[0]?.hideCount, 'the press hides nothing').toBe(0)
})

// ---- every other event gives nothing and changes nothing

const IGNORED: [string, MouseEvent][] = [
  ['a left click', event('click', 'left', { clickCount: 1 })],
  ['a left release', event('release', 'left')],
  ['a left drag', event('drag', 'left')],
  ['a move', event('move', 'none')],
  ['a wheel scroll down', event('wheel', 'none', { wheelDelta: 1 })],
  ['a wheel scroll up', event('wheel', 'none', { wheelDelta: -1 })],
  ['a middle press', event('press', 'middle')],
  ['a right press', event('press', 'right')],
]

for (const [name, e] of IGNORED) {
  test(`${name} on the unfocused pane answers undefined, and the pane keeps its focus state and its lines`, async () => {
    const host = await onWithReading()
    const before = component(host).render(60) as string[]
    expect(mouse(host, e)).toBeUndefined()
    expect(component(host).focused, 'still unfocused').toBeFalsy()
    expect(cursorLines(host), 'no cursor row').toEqual([])
    expect(component(host).render(60), 'the same lines').toEqual(before)
    expect(marks(host)).toEqual([])
  })

  test(`${name} on the focused pane answers undefined, and the pane stays focused with the same lines`, async () => {
    const host = await onWithReading()
    await host.pressShortcut(FOCUS_KEY)
    const before = component(host).render(60) as string[]
    expect(cursorLines(host).length, 'the pane is focused').toBe(1)
    expect(mouse(host, e)).toBeUndefined()
    expect(component(host).render(60), 'the same lines').toEqual(before)
    expect(marks(host)).toEqual([])
  })
}

// ---- the focused property

test('Pi sets focused = false on the component: the pane state unfocuses, the cursor goes, and the border draws dim', async () => {
  const host = await onWithReading()
  await host.pressShortcut(FOCUS_KEY)
  expect(cursorLines(host).length, 'focused first').toBe(1)
  component(host).focused = false
  expect(component(host).focused, 'reads back false').toBe(false)
  expect(cursorLines(host), 'no cursor row once the editor has the focus').toEqual([])
  const rendered = component(host).render(60) as string[]
  expect(rendered[0]?.startsWith('\x1b[2m╭'), 'the top border edge is dim').toBe(true)
  expect(rendered.at(-1)?.startsWith('\x1b[2m╰'), 'the bottom border edge is dim').toBe(true)
})

test('Pi sets focused = true on the component: the pane state focuses, the cursor shows, and the border draws lit', async () => {
  const host = await onWithReading()
  expect(cursorLines(host), 'unfocused first').toEqual([])
  component(host).focused = true
  expect(component(host).focused, 'reads back true').toBe(true)
  expect(cursorLines(host).length, 'the focused row draws the cursor').toBe(1)
  const rendered = component(host).render(60) as string[]
  expect(rendered[0]?.startsWith('\x1b[36m╭'), 'the top border edge is lit').toBe(true)
  expect(rendered.at(-1)?.startsWith('\x1b[36m╰'), 'the bottom border edge is lit').toBe(true)
})

test('the focused property is one source of truth: alt+p reads as focused, and a later focused = false unfocuses it', async () => {
  const host = await onWithReading()
  await host.pressShortcut(FOCUS_KEY)
  expect(component(host).focused, 'alt+p focused the pane').toBe(true)
  component(host).focused = false
  expect(component(host).focused).toBe(false)
  expect(cursorLines(host)).toEqual([])
})

test('a click into the editor (Pi sets focused = false) after a left press leaves the pane unfocused, and a second press focuses it again', async () => {
  const host = await onWithReading()
  expect(mouse(host, event('press', 'left'))).toEqual({ focus: true })
  component(host).focused = true
  component(host).focused = false
  expect(cursorLines(host), 'the editor click gave the focus back').toEqual([])
  expect(mouse(host, event('press', 'left'))).toEqual({ focus: true })
  expect(cursorLines(host).length, 'the second press focuses again').toBe(1)
})

// ---- the bottom border names the move (Pi)

test('the last line of the Pi pane holds the unfocused hint while the editor has the focus, and not the focused hint', async () => {
  const host = await onWithReading()
  const last = inner(lastLine(host))
  expect(last).toContain(HINT_UNFOCUSED)
  expect(last).not.toContain(HINT_FOCUSED)
})

test('the last line of the Pi pane holds the focused hint after alt+p, and not the unfocused hint', async () => {
  const host = await onWithReading()
  await host.pressShortcut(FOCUS_KEY)
  const last = inner(lastLine(host))
  expect(last).toContain(HINT_FOCUSED)
  expect(last).not.toContain(HINT_UNFOCUSED)
})

test('the hint follows the focus: a left press gives the focused hint, and focused = false gives the unfocused hint again', async () => {
  const host = await onWithReading()
  mouse(host, event('press', 'left'))
  expect(inner(lastLine(host)), 'after the press').toContain(HINT_FOCUSED)
  component(host).focused = false
  expect(inner(lastLine(host)), 'after Pi gives the focus back').toContain(HINT_UNFOCUSED)
  component(host).focused = true
  expect(inner(lastLine(host)), 'after Pi sets focused = true').toContain(HINT_FOCUSED)
})

test('the hint sits in the bottom border: the last line still starts with the corner and ends with the corner', async () => {
  const host = await onWithReading()
  const last = plain(lastLine(host))
  expect(last.startsWith('╰'), 'the left corner').toBe(true)
  expect(last.endsWith('╯'), 'the right corner').toBe(true)
  expect(last, 'the hint is in that line').toContain(HINT_UNFOCUSED)
})

test('an empty pane (the reader on, no reading yet) also names the move in its bottom border', async () => {
  const { host } = await start()
  await host.runCommand('priority-on')
  expect(inner(lastLine(host))).toContain(HINT_UNFOCUSED)
})

// ---- a held question card

test('a held question card that has the focus shows the focused hint in the bottom border', async () => {
  const s = await begin()
  void ask(s).promise
  await waitForCard(s.host)
  expect(cardShown(s.host), 'the question card is in the pane').toBe(true)
  const last = inner(lastLine(s.host))
  expect(last).toContain(HINT_FOCUSED)
  expect(last).not.toContain(HINT_UNFOCUSED)
})

// ---- OMP

const asOmp = () => Object.defineProperty(process.versions, 'bun', { value: '1.3.0', configurable: true, enumerable: true })

test('in OMP the widget border holds the open-card hint in its last line', async () => {
  asOmp()
  const host = await startPackage({ handle: 'omp-modal' })
  await host.runCommand('priority-on')
  const widget = widgetLines(host, 'priority-reader')
  expect(widget.length, 'the widget draws the pane').toBeGreaterThan(0)
  const last = inner(widget.at(-1) ?? '')
  expect(last).toContain(HINT_WIDGET)
  expect(last, 'not the Pi hint').not.toContain(HINT_UNFOCUSED)
  expect(last, 'not the modal hint').not.toContain(HINT_MODAL)
})

test('in OMP the widget keeps the open-card hint after a reading is saved', async () => {
  asOmp()
  const host = await startPackage({ handle: 'omp-modal' })
  await host.runCommand('priority-on')
  await stopAndRead(host, 'L1', 'session_stop')
  expect(inner(widgetLines(host, 'priority-reader').at(-1) ?? '')).toContain(HINT_WIDGET)
})

test('in OMP the card modal border holds the close hint in its last line', async () => {
  asOmp()
  const host = await startPackage({ handle: 'omp-modal' })
  await host.runCommand('priority-on')
  await host.pressShortcut(OMP_KEY)
  const last = inner(lastLine(host))
  expect(last).toContain(HINT_MODAL)
  expect(last, 'not the widget hint').not.toContain(HINT_WIDGET)
  expect(last, 'not the Pi hint').not.toContain(HINT_UNFOCUSED)
})

// ---- the hint is cut to the width

test('at width 36 every line of the pane keeps 36 columns, and the last line is a full border that holds the hint', async () => {
  const host = await onWithReading()
  const rendered = component(host).render(36) as string[]
  for (const line of rendered) expect(width(line), `columns of ${JSON.stringify(plain(line))}`).toBe(36)
  expect(inner(rendered.at(-1) ?? '')).toContain(HINT_UNFOCUSED)
})

test('at width 36 the focused pane keeps every line at 36 columns and shows the focused hint', async () => {
  const host = await onWithReading()
  component(host).focused = true
  const rendered = component(host).render(36) as string[]
  for (const line of rendered) expect(width(line), `columns of ${JSON.stringify(plain(line))}`).toBe(36)
  expect(inner(rendered.at(-1) ?? '')).toContain(HINT_FOCUSED)
})

// The empty pane draws at any width. The card of a reading throws below 27 columns, which is not a slice 25 matter (see the suggestions).
test('where the width is too small for the hint, the hint is cut and the bottom border keeps its width', async () => {
  const { host } = await start()
  await host.runCommand('priority-on')
  const narrow = 20 // the inner width is 16 columns, and the longest hint takes 21
  const unfocused = (component(host).render(narrow) as string[]).at(-1) ?? ''
  expect(width(unfocused), 'the unfocused border keeps its width').toBe(narrow)
  expect(inner(unfocused), 'the unfocused hint is cut, not whole').not.toContain(HINT_UNFOCUSED)
  expect(inner(unfocused), 'the cut hint keeps its first words').toContain('alt+p')
  component(host).focused = true
  const focused = (component(host).render(narrow) as string[]).at(-1) ?? ''
  expect(width(focused), 'the focused border keeps its width').toBe(narrow)
  expect(inner(focused), 'the focused hint is cut, not whole').not.toContain(HINT_FOCUSED)
  expect(inner(focused), 'the cut hint keeps its first words').toContain('esc:')
})

// ---- a lost focus clears the overlay focus restore of Pi
// Pi keeps an "overlay focus restore" for an overlay that had the focus. After a click in the editor, the next key gives the focus back to the pane
// unless the overlay handle's unfocus() clears the restore. Pi calls the setter in the middle of setFocusInternal, so the pane calls unfocus() later.
// The fake handle answers isFocused() from `overlay.hostFocused` when a test sets it, as Pi would after a click in the editor.
// The fake calls component.focused = false inside unfocus() and hide(), as Pi does.

const overlayOf = (host: Host) => {
  const overlay = host.overlays[0]
  expect(overlay, 'the pane overlay').toBeDefined()
  return overlay as NonNullable<typeof overlay>
}

// The host click in the editor: Pi moves the focus away, so the handle is no longer focused, and Pi sets the property.
function clickInEditor(host: Host) {
  overlayOf(host).hostFocused = false
  component(host).focused = false
}

test('a click in the editor after alt+p: unfocus() is not called inside the setter, and is called exactly once after it', async () => {
  const host = await onWithReading()
  await host.pressShortcut(FOCUS_KEY)
  const overlay = overlayOf(host)
  expect(overlay.unfocusCount, 'no unfocus yet').toBe(0)
  clickInEditor(host)
  expect(overlay.unfocusCount, 'never synchronously inside the setter').toBe(0)
  await settle()
  expect(overlay.unfocusCount, 'one unfocus() clears the restore').toBe(1)
  expect(overlay.focusCount, 'focus() is not called again').toBe(1)
  expect(cursorLines(host), 'the pane stays unfocused').toEqual([])
})

test('a click in the editor after a left press: unfocus() is called exactly once after the setter', async () => {
  const host = await onWithReading()
  mouse(host, event('press', 'left'))
  component(host).focused = true // Pi follows the { focus: true } answer
  const overlay = overlayOf(host)
  clickInEditor(host)
  expect(overlay.unfocusCount, 'not inside the setter').toBe(0)
  await settle()
  expect(overlay.unfocusCount).toBe(1)
})

test('when the handle reports isFocused() true after the setter (the focus came back), unfocus() is not called', async () => {
  const host = await onWithReading()
  await host.pressShortcut(FOCUS_KEY)
  const overlay = overlayOf(host)
  overlay.hostFocused = true
  component(host).focused = false
  await settle()
  expect(overlay.unfocusCount, 'the handle is focused, so nothing is cleared').toBe(0)
})

test('the handle is read when the call runs, not when the setter runs: a focus that came back in between cancels the unfocus()', async () => {
  const host = await onWithReading()
  await host.pressShortcut(FOCUS_KEY)
  const overlay = overlayOf(host)
  overlay.hostFocused = false
  component(host).focused = false
  overlay.hostFocused = true // before the microtask runs
  await settle()
  expect(overlay.unfocusCount).toBe(0)
})

test('esc on the focused pane calls unfocus() exactly once in total, with the setter that Pi runs inside it adding no second call', async () => {
  const host = await onWithReading()
  await host.pressShortcut(FOCUS_KEY)
  const overlay = overlayOf(host)
  host.live()?.component.handleInput('\x1b')
  await settle()
  expect(overlay.unfocusCount, 'one unfocus() call in total').toBe(1)
  expect(overlay.hideCount, 'the first esc does not hide').toBe(0)
  expect(component(host).focused, 'the pane reads unfocused').toBeFalsy()
  expect(cursorLines(host)).toEqual([])
})

test('the second esc hides the pane, and the setter that Pi runs inside hide() calls no unfocus()', async () => {
  const host = await onWithReading()
  await host.pressShortcut(FOCUS_KEY)
  const overlay = overlayOf(host)
  host.live()?.component.handleInput('\x1b')
  await settle()
  host.live()?.component.handleInput('\x1b')
  await settle()
  expect(overlay.hideCount + overlay.hiddenCalls.filter(Boolean).length, 'the pane is hidden').toBeGreaterThan(0)
  expect(overlay.unfocusCount, 'still the one call of the first esc').toBe(1)
})

test('/priority-off on a focused pane hides it, and the setter that Pi runs inside hide() calls no unfocus()', async () => {
  const host = await onWithReading()
  await host.pressShortcut(FOCUS_KEY)
  const overlay = overlayOf(host)
  await host.runCommand('priority-off')
  await settle()
  expect(overlay.hideCount + overlay.hiddenCalls.filter(Boolean).length, 'the pane is hidden').toBeGreaterThan(0)
  expect(overlay.unfocusCount, 'no unfocus() call').toBe(0)
})

test('focused = true calls neither focus() nor unfocus() on the handle', async () => {
  const host = await onWithReading()
  const overlay = overlayOf(host)
  component(host).focused = true
  await settle()
  expect(overlay.focusCount, 'no focus() call').toBe(0)
  expect(overlay.unfocusCount, 'no unfocus() call').toBe(0)
  expect(cursorLines(host).length, 'the pane reads focused').toBe(1)
})

test('focused = false on a pane that was not focused calls no unfocus()', async () => {
  const host = await onWithReading()
  const overlay = overlayOf(host)
  overlay.hostFocused = false
  component(host).focused = false
  await settle()
  expect(overlay.unfocusCount).toBe(0)
})

test('focused = false twice after one focus calls unfocus() once', async () => {
  const host = await onWithReading()
  await host.pressShortcut(FOCUS_KEY)
  const overlay = overlayOf(host)
  clickInEditor(host)
  component(host).focused = false
  await settle()
  expect(overlay.unfocusCount).toBe(1)
})

test('in OMP, focused = false throws nothing and calls no handle method: the modal handle has close() only', async () => {
  asOmp()
  const host = await startPackage({ handle: 'omp-modal' })
  await host.runCommand('priority-on')
  await host.pressShortcut(OMP_KEY)
  const overlay = overlayOf(host)
  expect(() => { component(host).focused = false }).not.toThrow()
  await settle()
  expect(overlay.unfocusCount + overlay.hideCount + overlay.hiddenCalls.length + overlay.closeCount, 'no handle call').toBe(0)
})
