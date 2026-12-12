// Slice 25 (review finding): the pane's own dialog keeps Pi's overlay focus restore.
// In Pi 1.8.0, ctx.ui.input moves the focus to the dialog and Pi sets pane.focused = false. When the dialog closes, pi-tui's restore gives the focus
// back to the pane, but only if nobody called the overlay handle's unfocus() meanwhile. The lost-focus fix must therefore stay quiet during a dialog.
// The fake models that: `modelPiDialog` wraps ctx.ui.input so that, while the dialog is pending, the handle is not focused and the component has focused = false,
// and when it resolves the focus returns to the pane (focused = true) only if no unfocus() ran on the handle in between.
// `typeKey` models the key routing of Pi: a key reaches the pane only while the pane has the focus, and the editor gets it otherwise.
import { expect, test } from 'vitest'
import { settle } from './test_support/fake_pi'
import type { Host } from './test_support/fake_pi'
import { DOWN, marks, press, withReading } from './test_support/act_support'
import { ask, begin, focusOn, pickOption, settled, waitForCard } from './test_support/question_support'

const FOCUS_KEY = 'alt+p'

type DialogLog = { opened: number; closed: number; unfocusDuring: number }

// Call it after the package is loaded and before the key that opens a dialog. The wrapped ui.input still gives the answer of the recorder.
function modelPiDialog(host: Host): DialogLog {
  const ui = host.ctx.ui as unknown as { input(...args: unknown[]): Promise<string | undefined> }
  const answer = ui.input
  const log: DialogLog = { opened: 0, closed: 0, unfocusDuring: -1 }
  ui.input = async (...args) => {
    const overlay = host.overlays[0]
    if (!overlay) throw new Error('a pane overlay is open')
    const before = overlay.unfocusCount
    log.opened++
    overlay.hostFocused = false // Pi moves the focus to the dialog
    overlay.component.focused = false
    await settle() // the person types; the microtasks and timers of the pane run
    const typed = await answer(...args)
    log.unfocusDuring = overlay.unfocusCount - before
    if (overlay.unfocusCount === before) {
      overlay.hostFocused = true // the restore gives the focus back to the pane
      overlay.component.focused = true
    }
    log.closed++
    return typed
  }
  return log
}

const closed = async (log: DialogLog, count = 1) => {
  for (let i = 0; i < 200 && log.closed < count; i++) await settle()
  expect(log.closed, 'the dialog resolved').toBe(count)
  await settle()
}

// A key goes to the pane while the handle is focused, and to the editor otherwise.
async function typeKey(host: Host, key: string): Promise<'pane' | 'editor'> {
  const overlay = host.live()
  const paneHasIt = overlay !== undefined && (overlay.hostFocused ?? overlay.focusCount > overlay.unfocusCount)
  if (paneHasIt) overlay.component.handleInput(key)
  await settle()
  return paneHasIt ? 'pane' : 'editor'
}

const unfocusCalls = (host: Host) => host.overlays[0]?.unfocusCount ?? -1

async function focusedReading() {
  const started = await withReading()
  await started.host.pressShortcut(FOCUS_KEY)
  expect(started.host.overlays[0]?.focusCount, 'the pane is focused first').toBe(1)
  return started
}

// ---- n on a reading card

test('n on a focused reading card: the host unfocuses the pane for the dialog, and no unfocus() reaches the handle, during the dialog or after it', async () => {
  const { host, rec } = await focusedReading()
  rec.answers.push('a note')
  const log = modelPiDialog(host)
  host.live()?.component.handleInput('n')
  await closed(log)
  expect(rec.inputs.length, 'one dialog').toBe(1)
  expect(log.unfocusDuring, 'no unfocus() while the dialog is open').toBe(0)
  expect(unfocusCalls(host), 'no unfocus() after it closed').toBe(0)
})

test('after the note dialog the keys reach the pane again: the next r marks the card Right', async () => {
  const { host, rec } = await focusedReading()
  rec.answers.push('a note')
  const log = modelPiDialog(host)
  host.live()?.component.handleInput('n')
  await closed(log)
  expect(host.overlays[0]?.component.focused, 'the restore gave the focus back').toBe(true)
  expect(await typeKey(host, 'r'), 'the key goes to the pane, not the editor').toBe('pane')
  expect(marks(host).at(-1)).toMatchObject({ n: 1, mark: { verdict: 'right', note: 'a note' } })
})

test('a cancelled note dialog also keeps the restore: no unfocus(), and the next r marks the card', async () => {
  const { host, rec } = await focusedReading()
  const log = modelPiDialog(host) // no answer queued: the person cancels
  host.live()?.component.handleInput('n')
  await closed(log)
  expect(rec.inputs.length).toBe(1)
  expect(log.unfocusDuring).toBe(0)
  expect(unfocusCalls(host)).toBe(0)
  expect(await typeKey(host, 'r')).toBe('pane')
  expect(marks(host).at(-1)).toMatchObject({ n: 1, mark: { verdict: 'right' } })
})

test('two dialogs in a row each keep the restore, and r still marks the card after the second', async () => {
  const { host, rec } = await focusedReading()
  rec.answers.push('first', 'second')
  const log = modelPiDialog(host)
  host.live()?.component.handleInput('n')
  await closed(log, 1)
  expect(await typeKey(host, 'n'), 'the second n reaches the pane').toBe('pane')
  await closed(log, 2)
  expect(unfocusCalls(host), 'no unfocus() in either dialog').toBe(0)
  expect(await typeKey(host, 'r')).toBe('pane')
  expect(marks(host).at(-1)).toMatchObject({ n: 1, mark: { verdict: 'right', note: 'second' } })
})

// ---- o on a decide step

test('o on a decide step: no unfocus() during or after the dialog, and the next r marks the card', async () => {
  const { host, rec } = await focusedReading()
  await press(host, DOWN, DOWN)
  rec.answers.push('per session')
  const log = modelPiDialog(host)
  host.live()?.component.handleInput('o')
  await closed(log)
  expect(rec.inputs.length, 'one dialog').toBe(1)
  expect(log.unfocusDuring, 'no unfocus() while the dialog is open').toBe(0)
  expect(unfocusCalls(host), 'no unfocus() after it closed').toBe(0)
  expect(await typeKey(host, 'r'), 'the key goes to the pane').toBe('pane')
  expect(marks(host).at(-1)).toMatchObject({ n: 1, mark: { verdict: 'right' } })
})

// ---- o on a held question card

async function heldWithAllAnswered() {
  const s = await begin()
  const call = ask(s)
  await waitForCard(s.host)
  await pickOption(s.host, 'session file')
  await focusOn(s.host, 'Unit')
  s.rec.answers.push('Redis')
  const log = modelPiDialog(s.host)
  return { s, call, log }
}

test('o on a held question card: no unfocus() during or after the dialog', async () => {
  const { s, log } = await heldWithAllAnswered()
  s.host.live()?.component.handleInput('o')
  await closed(log)
  expect(s.rec.inputs.length, 'one dialog').toBe(1)
  expect(log.unfocusDuring, 'no unfocus() while the dialog is open').toBe(0)
  expect(unfocusCalls(s.host), 'no unfocus() after it closed').toBe(0)
})

test('on a held question with every question answered, s sends the answers after the o dialog', async () => {
  const { s, call, log } = await heldWithAllAnswered()
  s.host.live()?.component.handleInput('o')
  await closed(log)
  expect(await typeKey(s.host, 's'), 'the key goes to the pane, not the editor').toBe('pane')
  const outcome = await settled(call)
  expect(outcome.kind, 'the held call returns its answers').toBe('value')
  if (outcome.kind === 'value') expect(outcome.value.details.answers['Which checks run on save?']).toBe('Redis')
})

// ---- outside a dialog the lost focus still clears the restore

test('after a dialog closed, a click in the editor still gives exactly one unfocus() after the setter', async () => {
  const { host, rec } = await focusedReading()
  rec.answers.push('a note')
  const log = modelPiDialog(host)
  host.live()?.component.handleInput('n')
  await closed(log)
  expect(unfocusCalls(host), 'none so far').toBe(0)
  const overlay = host.overlays[0]
  if (!overlay) throw new Error('a pane overlay is open')
  overlay.hostFocused = false
  overlay.component.focused = false
  expect(overlay.unfocusCount, 'never inside the setter').toBe(0)
  await settle()
  expect(overlay.unfocusCount, 'one unfocus() clears the restore').toBe(1)
})

test('with no dialog open, focused = false with an unfocused handle gives exactly one unfocus() after the setter', async () => {
  const { host } = await focusedReading()
  const overlay = host.overlays[0]
  if (!overlay) throw new Error('a pane overlay is open')
  overlay.hostFocused = false
  overlay.component.focused = false
  expect(overlay.unfocusCount, 'never inside the setter').toBe(0)
  await settle()
  expect(overlay.unfocusCount).toBe(1)
})
