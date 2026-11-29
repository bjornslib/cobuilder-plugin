import assert from 'node:assert/strict'
import { rm } from 'node:fs/promises'
import { afterEach, beforeEach, test } from 'vitest'
import { loadHostProbe, makeFakePi, makeProbeDir, readProbeLines, until } from './fake_pi'
import type { FakePi } from './fake_pi'

let dir: string

beforeEach(async () => {
  dir = await makeProbeDir()
  process.env.HOST_PROBE_DIR = dir
})

afterEach(async () => {
  delete process.env.HOST_PROBE_DIR
  await rm(dir, { recursive: true, force: true })
})

async function openProbePane(fake: FakePi) {
  const pending = fake.runCommand('pane')
  assert.equal(await until(() => fake.overlays.length === 1), true, '/host-probe pane opens one overlay')
  return { pending, overlay: fake.overlays[0] }
}

test('/host-probe pane uses ctx.ui.custom with overlay placement and logs open', async () => {
  const hostProbe = await loadHostProbe()
  const fake = makeFakePi()
  hostProbe(fake.pi)

  const { pending, overlay } = await openProbePane(fake)
  assert.equal(overlay.options.overlay, true)
  assert.equal(overlay.options.overlayOptions?.anchor, 'right-center')
  assert.equal(overlay.options.overlayOptions?.nonCapturing, true)
  assert.deepEqual((await readProbeLines()).map((line) => [line.kind, line.event]), [['pane', 'open']])

  overlay.done(undefined)
  await pending
})

test('each render logs render with the supplied terminal columns', async () => {
  const hostProbe = await loadHostProbe()
  const fake = makeFakePi()
  hostProbe(fake.pi)
  const { pending, overlay } = await openProbePane(fake)

  assert.ok(Array.isArray(overlay.component.render(73)), 'render returns terminal lines')
  overlay.component.render(91)
  const renders = (await readProbeLines()).filter((line) => line.kind === 'pane' && line.event === 'render')
  assert.deepEqual(renders.map((line) => line.detail?.columns), [73, 91])

  overlay.done(undefined)
  await pending
})

test('component input logs the key carried by the pane input event', async () => {
  const hostProbe = await loadHostProbe()
  const fake = makeFakePi()
  hostProbe(fake.pi)
  const { pending, overlay } = await openProbePane(fake)

  overlay.component.handleInput('x')
  const inputs = (await readProbeLines()).filter((line) => line.kind === 'pane' && line.event === 'input')
  assert.equal(inputs.length, 1)
  assert.equal(inputs[0].detail?.key, 'x')

  overlay.done(undefined)
  await pending
})

test('alt+p logs the shortcut and focuses the overlay', async () => {
  const hostProbe = await loadHostProbe()
  const fake = makeFakePi()
  hostProbe(fake.pi)

  const pending = fake.pressShortcut()
  assert.equal(await until(() => fake.overlays.length === 1), true, 'alt+p opens the probe overlay')
  const overlay = fake.overlays[0]
  assert.equal(overlay.focusCount, 1, 'the overlay handle receives focus')
  const keys = (await readProbeLines()).filter((line) => line.kind === 'key')
  assert.deepEqual(keys.map((line) => line.event), ['alt+p'])

  overlay.done(undefined)
  await pending
})

test('disposing the pane logs close', async () => {
  const hostProbe = await loadHostProbe()
  const fake = makeFakePi()
  hostProbe(fake.pi)
  const { pending, overlay } = await openProbePane(fake)

  assert.equal(typeof overlay.component.dispose, 'function', 'the pane has a dispose hook')
  overlay.component.dispose()
  assert.deepEqual((await readProbeLines()).map((line) => line.event), ['open', 'close'])

  overlay.done(undefined)
  await pending
})
