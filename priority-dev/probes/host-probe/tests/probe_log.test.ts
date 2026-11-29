import assert from 'node:assert/strict'
import { readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, test, vi } from 'vitest'
import { loadProbeLog, makeProbeDir, readProbeLines } from './fake_pi'

let dir: string

beforeEach(async () => {
  dir = await makeProbeDir()
  process.env.HOST_PROBE_DIR = dir
})

afterEach(async () => {
  vi.restoreAllMocks()
  delete process.env.HOST_PROBE_DIR
  await rm(dir, { recursive: true, force: true })
})

test('logLine appends one parseable JSON line with the probe fields per call', async () => {
  const logLine = await loadProbeLog()
  assert.equal(typeof logLine, 'function', 'probe_log.ts exports logLine')

  logLine({ kind: 'stop', event: 'agent_settled', turn: 2, sessionId: 'S1', leafId: 'L1', detail: { main: true } })
  logLine({ kind: 'key', event: 'alt+p' })

  const lines = await readProbeLines()
  assert.equal(lines.length, 2, 'two calls append exactly two lines')
  assert.equal(lines[0].host, 'pi')
  assert.equal(lines[0].kind, 'stop')
  assert.equal(lines[0].event, 'agent_settled')
  assert.equal(lines[0].turn, 2)
  assert.equal(lines[0].sessionId, 'S1')
  assert.equal(lines[0].leafId, 'L1')
  assert.deepEqual(lines[0].detail, { main: true })
  assert.equal(new Date(lines[0].at).toISOString(), lines[0].at, 'at is an ISO timestamp')
  assert.equal(lines[1].event, 'alt+p')
})

test('the default log path is <os.tmpdir()>/host-probe/probe.jsonl', async () => {
  const logLine = await loadProbeLog()
  delete process.env.HOST_PROBE_DIR
  vi.spyOn(os, 'tmpdir').mockReturnValue(dir)

  logLine({ kind: 'session', event: 'start' })

  const text = await readFile(join(dir, 'host-probe', 'probe.jsonl'), 'utf8')
  assert.equal(JSON.parse(text.trim()).event, 'start')
})

test('an unwritable log path never throws', async () => {
  const logLine = await loadProbeLog()
  const fileInsteadOfDirectory = join(dir, 'not-a-directory')
  await writeFile(fileInsteadOfDirectory, 'occupied')
  process.env.HOST_PROBE_DIR = fileInsteadOfDirectory

  assert.doesNotThrow(() => logLine({ kind: 'stop', event: 'agent_settled' }), 'logLine swallows the write failure')
})

test('logLine creates a missing log directory before appending', async () => {
  const logLine = await loadProbeLog()
  const nested = join(dir, 'missing', 'nested')
  process.env.HOST_PROBE_DIR = nested

  logLine({ kind: 'pane', event: 'open' })

  const lines = await readProbeLines(nested)
  assert.deepEqual(lines.map((line) => line.event), ['open'])
})
