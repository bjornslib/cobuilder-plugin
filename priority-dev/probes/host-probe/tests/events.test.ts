import assert from 'node:assert/strict'
import { readFile, rm } from 'node:fs/promises'
import { afterEach, beforeEach, test } from 'vitest'
import { loadHostProbe, makeFakePi, makeProbeDir, readProbeLines } from './fake_pi'

let dir: string

beforeEach(async () => {
  dir = await makeProbeDir()
  process.env.HOST_PROBE_DIR = dir
})

afterEach(async () => {
  delete process.env.HOST_PROBE_DIR
  await rm(dir, { recursive: true, force: true })
})

test('the package manifest exposes one Pi extension and wildcard host peers', async () => {
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  assert.deepEqual(
    {
      name: manifest.name,
      keywords: manifest.keywords,
      pi: manifest.pi,
      peerDependencies: manifest.peerDependencies,
    },
    {
      name: 'host-probe',
      keywords: ['pi-package'],
      pi: { extensions: ['./index.ts'] },
      peerDependencies: { '@earendil-works/pi-coding-agent': '*', omp: '*' },
    },
  )
})

test('loading registers the common host events, command, shortcut, and question tool', async () => {
  const hostProbe = await loadHostProbe()
  const fake = makeFakePi()

  hostProbe(fake.pi)

  for (const event of ['agent_settled', 'agent_end', 'turn_end', 'session_stop', 'session_start', 'before_agent_start', 'tool_call']) {
    assert.ok(fake.handlers.has(event), `${event} is registered`)
  }
  assert.ok(fake.commands.has('host-probe'), '/host-probe is registered')
  assert.ok(fake.shortcuts.has('alt+p'), 'alt+p is registered')
  assert.ok(fake.tools.has('AskUserQuestion'), 'AskUserQuestion is registered')
})

test.each(['agent_settled', 'agent_end', 'turn_end', 'session_stop'])('%s writes one stop line carrying its event name', async (eventName) => {
  const hostProbe = await loadHostProbe()
  const fake = makeFakePi()
  hostProbe(fake.pi)

  await fake.fire(eventName)

  const lines = await readProbeLines()
  assert.equal(lines.length, 1, 'one fired event appends one line')
  assert.equal(lines[0].kind, 'stop')
  assert.equal(lines[0].event, eventName)
})

test('two stop events append two lines and carry the current prompt count', async () => {
  const hostProbe = await loadHostProbe()
  const fake = makeFakePi()
  hostProbe(fake.pi)

  await fake.fire('before_agent_start', { messageType: 'user' })
  await fake.fire('agent_settled')
  await fake.fire('session_stop')

  const lines = await readProbeLines()
  assert.deepEqual(lines.map((line) => [line.kind, line.event]), [
    ['stop', 'agent_settled'],
    ['stop', 'session_stop'],
  ])
  assert.deepEqual(lines.map((line) => line.turn), [1, 1])
})

test('session_start writes a session start line, not a stop', async () => {
  const hostProbe = await loadHostProbe()
  const fake = makeFakePi()
  hostProbe(fake.pi)

  await fake.fire('session_start', { reason: 'startup' })

  const lines = await readProbeLines()
  assert.deepEqual(lines.map((line) => [line.kind, line.event]), [['session', 'start']])
})
