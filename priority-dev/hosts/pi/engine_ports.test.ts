// Slice 12: engine_ports.ts builds the three ports of the core from Pi (epic-E6-design, "Types & Signatures": enginePorts(pi, cwd)).
// The process port runs through pi.exec, the clock through timers, and the store over a map. Only this file calls pi.exec.
import { afterEach, expect, test, vi } from 'vitest'
import { load, makeHost } from './test_support/fake_pi'

afterEach(() => { vi.useRealTimers() })

async function ports(host = makeHost()) {
  const mod = await load('engine_ports.ts')
  expect(typeof mod.enginePorts, 'engine_ports.ts exports enginePorts').toBe('function')
  return { host, ports: mod.enginePorts(host.pi, () => '/work/app') as Record<string, any> }
}

test('the process port runs argv through pi.exec with the folder and the timeout, and maps code to exitCode', async () => {
  const { host, ports: p } = await ports()
  host.setExec(() => ({ stdout: '{"ok":true}', stderr: 'note', code: 0 }))
  const ok = await p.process.run(['uv', 'run', 'priority', 'read', '/x.jsonl'], { cwd: '/work/priority-dev', timeoutMs: 120_000 })
  expect(host.execCalls.length).toBe(1)
  const call = host.execCalls[0] as (typeof host.execCalls)[number]
  expect([call.command, call.args]).toEqual(['uv', ['run', 'priority', 'read', '/x.jsonl']])
  expect(call.options.cwd).toBe('/work/priority-dev')
  expect(call.options.timeout).toBe(120_000)
  expect(ok).toEqual({ exitCode: 0, stdout: '{"ok":true}', stderr: 'note' })
  host.setExec(() => ({ stdout: '', stderr: 'bad session file', code: 1 }))
  expect(await p.process.run(['uv', 'run', 'priority', 'read', '/y.jsonl'], { cwd: '/work/priority-dev', timeoutMs: 1000 })).toEqual({ exitCode: 1, stdout: '', stderr: 'bad session file' })
})

test('the store port keeps a value by key, lists keys, and forgets a deleted key', async () => {
  const { ports: p } = await ports()
  expect(await p.store.get('readings:S1')).toBeUndefined()
  await p.store.set('readings:S1', [{ n: 1 }])
  await p.store.set('pending:S1:t', { sessionId: 'S1' })
  expect(await p.store.get('readings:S1')).toEqual([{ n: 1 }])
  expect((await p.store.keys()).sort()).toEqual(['pending:S1:t', 'readings:S1'])
  await p.store.delete('pending:S1:t')
  expect(await p.store.get('pending:S1:t')).toBeUndefined()
  expect(await p.store.keys()).toEqual(['readings:S1'])
})

test('the clock port gives a number for now, and every() calls the function each period until cancelled', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const { ports: p } = await ports()
  expect(typeof p.clock.now()).toBe('number')
  let ticks = 0
  const timer = p.clock.every(120, () => { ticks++ })
  vi.advanceTimersByTime(360)
  expect(ticks, 'three periods').toBe(3)
  timer.cancel()
  vi.advanceTimersByTime(600)
  expect(ticks, 'no tick after cancel').toBe(3)
})
