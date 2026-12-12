// Slice 24: the editor keeps the keyboard (epic-E6-design, "Slice 24 detail"; IxD rows "Pane on /priority-on", "/priority-pane", "alt+p", "esc").
// /priority-on and /priority-pane open the pane and leave the focus in the editor. Only alt+p (alt+shift+r in OMP) and a held question focus it.
// Pi in Ghostty negotiates the kitty keyboard protocol, so esc arrives as `\x1b[27u` and its release as `\x1b[27;1:3u`. The pane reads those forms and acts only on a press.
// Pi drops key releases before handleInput. The fake host does not, so the pane must check the event type itself.
// The fake overlay is non-capturing. The host gives the keys to the pane only while the handle is focused, so `typeInto` models that routing.
import { afterEach, beforeEach, expect, test } from 'vitest'
import { stopAndRead } from './test_support/fake_pi'
import type { Host } from './test_support/fake_pi'
import { DOWN, OMP_KEY, TURN_STEPS, lines, marks, press, start } from './test_support/act_support'
import { ask, begin, cardShown, cursorRow, settled, waitForCard } from './test_support/question_support'
import { inner } from './test_support/pane_support'

const ESC = '\x1b'
const KITTY_ESC = '\x1b[27u'
const KITTY_ESC_REPEAT = '\x1b[27;1:2u'
const KITTY_ESC_RELEASE = '\x1b[27;1:3u'
const MOK_ESC = '\x1b[27;1;27~'
const DOWN_PRESS = '\x1b[1;1:1B'
const DOWN_REPEAT = '\x1b[1;1:2B'
const DOWN_RELEASE = '\x1b[1;1:3B'
const UP_PRESS = '\x1b[1;1:1A'
const UP_RELEASE = '\x1b[1;1:3A'
const PGDN_REPEAT = '\x1b[6;1:2~'
const PGDN_RELEASE = '\x1b[6;1:3~'
const ENTER_PRESS = '\x1b[13u'
const ENTER_RELEASE = '\x1b[13;1:3u'
const FOCUS = 'alt+p'

beforeEach(() => {
  delete (process.versions as Record<string, unknown>).bun
})
afterEach(() => {
  delete (process.versions as Record<string, unknown>).bun
})

const asOmp = () => Object.defineProperty(process.versions, 'bun', { value: '1.3.0', configurable: true, enumerable: true })

// A reader that is on, with one saved reading whose steps give three selectable rows. The pane is open and, after the fix, unfocused.
async function onWithReading() {
  const { host, rec } = await start({ steps: TURN_STEPS })
  await host.runCommand('priority-on')
  await stopAndRead(host, 'L1')
  return { host, rec }
}

// The key goes to the pane while its overlay has the focus, and to the editor otherwise (the routing of the Pi TUI).
function typeInto(host: Host, text: string): { editor: string; panePresses: number } {
  const overlay = host.live()
  const paneHasIt = overlay !== undefined && overlay.focusCount > overlay.unfocusCount
  let editor = ''
  let panePresses = 0
  for (const ch of text) {
    if (paneHasIt) {
      overlay.component.handleInput(ch)
      panePresses++
    } else editor += ch
  }
  return { editor, panePresses }
}

const cursorLines = (host: Host) => lines(host).map(inner).filter((l) => l.startsWith('› '))
const hidden = (host: Host, i = 0) => (host.overlays[i]?.hideCount ?? 0) + (host.overlays[i]?.hiddenCalls.filter(Boolean).length ?? 0)

// ---- /priority-on and /priority-pane leave the focus in the editor

test('/priority-on opens the overlay and calls focus() on the handle zero times', async () => {
  const { host } = await onWithReading()
  expect(host.overlays.length, 'one overlay opened').toBe(1)
  expect(host.live(), 'the pane is open and visible').toBeDefined()
  expect(host.overlays[0]?.focusCount, 'the pane keeps the editor focused').toBe(0)
})

test('after /priority-on a typed letter reaches the editor, and the pane never sees it and marks nothing', async () => {
  const { host } = await onWithReading()
  const typed = typeInto(host, 'rwen')
  expect(typed.editor, 'the editor holds the typed letters').toBe('rwen')
  expect(typed.panePresses, 'the pane handles none of them').toBe(0)
  expect(marks(host), 'the letter r did not mark the reading right').toEqual([])
})

test('the pane that /priority-on opens draws unfocused: no focused row, no inverse cursor', async () => {
  const { host } = await onWithReading()
  expect(cursorLines(host), 'no row holds the cursor while the editor has the focus').toEqual([])
})

test('/priority-pane from the hidden state opens the overlay and calls focus() zero times', async () => {
  const { host } = await onWithReading()
  await host.pressShortcut(FOCUS)
  host.live()?.component.handleInput(ESC)
  host.live()?.component.handleInput(ESC)
  expect(host.live(), 'the pane is hidden').toBeUndefined()
  await host.runCommand('priority-pane')
  const opened = host.overlays.at(-1)
  expect(host.live(), 'the pane is open again').toBeDefined()
  expect(opened?.focusCount, 'the new overlay was never focused').toBe(0)
  expect(host.overlays.reduce((sum, o) => sum + o.focusCount, 0) - 1, 'only the alt+p focus of this test').toBe(0)
})

test('/priority-pane with the reader off opens the pane and calls focus() zero times', async () => {
  const { host } = await start()
  await host.runCommand('priority-pane')
  expect(host.overlays.length).toBe(1)
  expect(host.overlays[0]?.focusCount).toBe(0)
})

test('a saved reading never focuses the pane', async () => {
  const { host } = await onWithReading()
  expect(host.overlays[0]?.focusCount, 'no focus() call after the reading is saved').toBe(0)
  expect(cursorLines(host), 'and the card draws unfocused').toEqual([])
})

// ---- alt+p focuses

test('alt+p calls focus() once and the pane draws its focused row', async () => {
  const { host } = await onWithReading()
  await host.pressShortcut(FOCUS)
  expect(host.overlays.length, 'no second overlay').toBe(1)
  expect(host.overlays[0]?.focusCount, 'one focus() call').toBe(1)
  expect(cursorLines(host).length, 'the focused row draws the cursor').toBe(1)
})

test('after alt+p, a letter goes to the pane, and a reading that is saved later keeps the focus where it is', async () => {
  const { host } = await onWithReading()
  await host.pressShortcut(FOCUS)
  const typed = typeInto(host, 'm')
  expect(typed.editor, 'the pane has the keys now').toBe('')
  expect(typed.panePresses).toBe(1)
  await stopAndRead(host, 'L2')
  expect(host.overlays[0]?.focusCount, 'the second reading made no focus() call').toBe(1)
})

// ---- esc in every encoding

test('a kitty esc press unfocuses a focused pane and keeps it visible', async () => {
  const { host } = await onWithReading()
  await host.pressShortcut(FOCUS)
  host.live()?.component.handleInput(KITTY_ESC)
  const overlay = host.overlays[0]
  expect(overlay?.unfocusCount, 'unfocus() once').toBe(1)
  expect(hidden(host), 'not hidden').toBe(0)
  expect(host.live(), 'still visible').toBeDefined()
  expect(cursorLines(host), 'drawn unfocused').toEqual([])
})

test('after the kitty esc press, its release keeps the pane visible and unfocused', async () => {
  const { host } = await onWithReading()
  await host.pressShortcut(FOCUS)
  host.live()?.component.handleInput(KITTY_ESC)
  host.live()?.component.handleInput(KITTY_ESC_RELEASE)
  expect(hidden(host), 'one press never unfocuses and then hides').toBe(0)
  expect(host.live(), 'still visible').toBeDefined()
  expect(host.overlays[0]?.unfocusCount, 'unfocused once, not twice').toBe(1)
  expect(host.overlays[0]?.focusCount).toBe(1)
})

test('a kitty esc repeat on a focused pane keeps the focus', async () => {
  const { host } = await onWithReading()
  await host.pressShortcut(FOCUS)
  host.live()?.component.handleInput(KITTY_ESC_REPEAT)
  expect(host.overlays[0]?.unfocusCount, 'no unfocus').toBe(0)
  expect(hidden(host), 'no hide').toBe(0)
  expect(cursorLines(host).length, 'still drawn focused').toBe(1)
})

test('a modifyOtherKeys esc press unfocuses a focused pane, and the legacy byte still does', async () => {
  const mok = await onWithReading()
  await mok.host.pressShortcut(FOCUS)
  mok.host.live()?.component.handleInput(MOK_ESC)
  expect(mok.host.overlays[0]?.unfocusCount, 'modifyOtherKeys esc').toBe(1)
  expect(hidden(mok.host)).toBe(0)
  const legacy = await onWithReading()
  await legacy.host.pressShortcut(FOCUS)
  legacy.host.live()?.component.handleInput(ESC)
  expect(legacy.host.overlays[0]?.unfocusCount, 'legacy esc').toBe(1)
})

test('a kitty esc press on an open, unfocused pane hides it, and a release or a repeat alone does not', async () => {
  const kept = await onWithReading()
  kept.host.live()?.component.handleInput(KITTY_ESC_RELEASE)
  kept.host.live()?.component.handleInput(KITTY_ESC_REPEAT)
  expect(hidden(kept.host), 'release and repeat do nothing').toBe(0)
  expect(kept.host.live()).toBeDefined()
  const gone = await onWithReading()
  gone.host.live()?.component.handleInput(KITTY_ESC)
  expect(hidden(gone.host), 'the press hides the pane').toBe(1)
  expect(gone.host.live()).toBeUndefined()
})

// ---- arrows and page keys

// The row that the cursor rests on after a run of keys, on a fresh host with the pane focused.
async function cursorAfter(...keys: string[]) {
  const { host } = await onWithReading()
  await host.pressShortcut(FOCUS)
  for (const key of keys) await press(host, key)
  return cursorLines(host)
}

test('a down press moves the focused row once, and its release does not move it again', async () => {
  const start0 = await cursorAfter()
  const one = await cursorAfter(DOWN)
  const two = await cursorAfter(DOWN, DOWN)
  expect(start0.length).toBe(1)
  expect(one, 'one down moves the row').not.toEqual(start0)
  expect(two, 'two downs move it again').not.toEqual(one)
  expect(await cursorAfter(DOWN_PRESS, DOWN_RELEASE), 'a kitty press then its release: one move').toEqual(one)
})

test('an up press then its release moves the focused row once', async () => {
  const one = await cursorAfter(DOWN)
  const two = await cursorAfter(DOWN, DOWN)
  expect(await cursorAfter(DOWN, DOWN, UP_PRESS, UP_RELEASE), 'up once, its release nothing').toEqual(one)
  expect(await cursorAfter(DOWN, DOWN, UP_RELEASE), 'a release alone moves nothing').toEqual(two)
})

test('a down repeat moves the focused row, so a held key scrolls the rows', async () => {
  const two = await cursorAfter(DOWN, DOWN)
  expect(await cursorAfter(DOWN_PRESS, DOWN_REPEAT, DOWN_RELEASE)).toEqual(two)
})

test('a PgDn repeat scrolls the body, and its release does not scroll it', async () => {
  const steps = Array.from({ length: 24 }, (_, i) => ({ kind: 'reply', text: `Do thing number ${i + 1}.` }))
  const { host } = await start({ steps })
  await host.runCommand('priority-on')
  await stopAndRead(host, 'L1')
  await host.pressShortcut(FOCUS)
  const top = lines(host).join('\n')
  await press(host, PGDN_RELEASE)
  expect(lines(host).join('\n'), 'a release alone does not scroll').toBe(top)
  await press(host, PGDN_REPEAT)
  expect(lines(host).join('\n'), 'a repeat scrolls one screen').not.toBe(top)
})

// ---- a held question

test('a held question still opens the card focused, after /priority-on left the focus in the editor', async () => {
  const s = await begin()
  expect(s.host.overlays[0]?.focusCount, 'before the question, the pane is unfocused').toBe(0)
  const call = ask(s)
  await waitForCard(s.host)
  expect(s.host.live()?.focusCount, 'the held question focuses the pane').toBeGreaterThanOrEqual(1)
  expect(cursorRow(s.host), 'the cursor rests on the first option').toMatch(/^› /)
  expect((await settled(call)).kind).toBe('pending')
})

test('a held question opens the card focused when the pane was hidden', async () => {
  const s = await begin()
  s.host.live()?.component.handleInput(KITTY_ESC)
  expect(cursorRow(s.host), 'nothing to unfocus: the pane starts unfocused, so the press hides it').toBeUndefined()
  expect(s.host.live(), 'the first press hid the unfocused pane').toBeUndefined()
  ask(s)
  await waitForCard(s.host)
  expect(s.host.live()?.focusCount).toBeGreaterThanOrEqual(1)
})

test('on the question card, a kitty esc press unfocuses and declines nothing, and its release does nothing', async () => {
  const s = await begin()
  const call = ask(s)
  await waitForCard(s.host)
  const overlay = s.host.live()
  await press(s.host, KITTY_ESC)
  expect(overlay?.unfocusCount, 'one unfocus').toBe(1)
  await press(s.host, KITTY_ESC_RELEASE)
  expect(overlay?.unfocusCount, 'the release made no second unfocus').toBe(1)
  expect(hidden(s.host), 'the card stays').toBe(0)
  expect((await settled(call)).kind, 'esc declines nothing').toBe('pending')
  expect(cardShown(s.host)).toBe(true)
})

test('on the question card, a kitty down press moves the cursor and its release does not', async () => {
  const s = await begin()
  ask(s)
  await waitForCard(s.host)
  const first = cursorRow(s.host)
  await press(s.host, DOWN_PRESS)
  const second = cursorRow(s.host)
  expect(second, 'the press moved the cursor').not.toBe(first)
  await press(s.host, DOWN_RELEASE)
  expect(cursorRow(s.host), 'the release did not move it').toBe(second)
})

test('on the question card, a kitty enter press picks the option and its release does not', async () => {
  const s = await begin()
  ask(s)
  await waitForCard(s.host)
  const before = cursorRow(s.host)
  await press(s.host, ENTER_RELEASE)
  expect(cursorRow(s.host), 'a release picks nothing').toBe(before)
  await press(s.host, ENTER_PRESS)
  expect(cursorRow(s.host), 'the press picks the option under the cursor').not.toBe(before)
})

// ---- OMP: the card is a modal on demand

const startOmp = async () => {
  asOmp()
  const s = await start({ handle: 'omp-modal', steps: TURN_STEPS })
  await s.host.runCommand('priority-on')
  await stopAndRead(s.host, 'L1', 'session_stop')
  return s
}

test('in OMP, esc in the kitty form closes the modal through close(), and a release alone leaves it open', async () => {
  const { host } = await startOmp()
  await host.pressShortcut(OMP_KEY)
  const overlay = host.overlays[0]
  host.live()?.component.handleInput(KITTY_ESC_RELEASE)
  expect(overlay?.closeCount, 'a release alone does not close').toBe(0)
  expect(host.live(), 'the modal stays open').toBeDefined()
  host.live()?.component.handleInput(KITTY_ESC_REPEAT)
  expect(overlay?.closeCount, 'a repeat does not close either').toBe(0)
  host.live()?.component.handleInput(KITTY_ESC)
  expect(overlay?.closeCount, 'the press closes it').toBe(1)
  expect(host.live(), 'no live modal').toBeUndefined()
})

test('in OMP, esc in the modifyOtherKeys form closes the modal', async () => {
  const { host } = await startOmp()
  await host.pressShortcut(OMP_KEY)
  host.live()?.component.handleInput(MOK_ESC)
  expect(host.overlays[0]?.closeCount).toBe(1)
})

test('in OMP, /priority-pane still opens the modal focused, so its card draws the focused row', async () => {
  const { host } = await startOmp()
  await host.runCommand('priority-pane')
  expect(host.overlays.length, 'one modal').toBe(1)
  expect(host.selects, 'no select fallback').toEqual([])
  expect(cursorLines(host).length, 'the modal has the keys, so the focused row draws').toBe(1)
})
