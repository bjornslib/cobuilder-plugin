// Slice 12, RED retry 2: what the off switch and a failed reading promise (IxD 3.2, 4.1, 5.1, 7.1; the /priority-off row of IxD 9).
// 1. After /priority-off a stop makes no process, store, status, widget, or overlay call.
// 2. A reading that runs when /priority-off arrives finishes without the pane opening or redrawing; a waiting stop is dropped with its pending record.
// 3. /priority-off hides the Pi overlay once and clears the status line; in OMP it closes the modal and clears the widget and the status line.
// 4. A failed reading stops the running indicator and raises no warning toast.
// The store of the core lives inside enginePorts, so a spy wraps it here to see the pending records and the writes.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { readingAnswer, settle, startPackage, stopAndRead, until } from './test_support/fake_pi'
import type { ExecFn, Host } from './test_support/fake_pi'
import { FRAMES, FRAME_MS, inner } from './test_support/pane_support'
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent'
import type * as EnginePorts from './engine_ports'
import type { StorePort } from './core/host_ports'

const spy = vi.hoisted(() => ({ stores: [] as StorePort[], writes: [] as string[] }))

vi.mock('./engine_ports', async (original) => {
  const actual = await original<typeof EnginePorts>()
  return {
    ...actual,
    enginePorts: (pi: ExtensionAPI, cwd: () => string) => {
      const ports = actual.enginePorts(pi, cwd)
      spy.stores.push(ports.store)
      const store = {
        ...ports.store,
        set: async (key: string, value: unknown) => { spy.writes.push(`set:${key}`); return ports.store.set(key, value) },
        delete: async (key: string) => { spy.writes.push(`delete:${key}`); return ports.store.delete(key) },
      }
      return { ...ports, store }
    },
  }
})

const OMP_KEY = 'alt+shift+r'
const KEY = 'priority-reader'

beforeEach(() => {
  spy.stores.length = 0
  spy.writes.length = 0
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
})
afterEach(() => {
  delete (process.versions as Record<string, unknown>).bun
  vi.useRealTimers()
})

const asOmp = () => Object.defineProperty(process.versions, 'bun', { value: '1.3.0', configurable: true, enumerable: true })
const pendingKeys = async () => ((await spy.stores[spy.stores.length - 1]!.keys()) as string[]).filter((k) => k.startsWith('pending:'))
const storedReadings = async () => ((await spy.stores[spy.stores.length - 1]!.get('readings:S-pi-1')) as unknown[] | undefined) ?? []
const header = (host: Host) => inner(((host.overlays.at(-1)?.component.render(60) ?? []) as string[])[0] ?? '')
const hasFrame = (text: string) => FRAMES.some((f) => text.includes(f))
const statusesOf = (host: Host) => host.statuses.filter((s) => s.key === KEY)
const latestWidget = (host: Host, key: string) => host.widgets.filter((w) => w.key === key).at(-1)

// A host whose first reading waits on a gate, so a test can switch the reader off while it runs.
function gated(over: { handle?: 'pi' | 'omp-modal' } = {}) {
  const gate = Promise.withResolvers<void>()
  const exec: ExecFn = async () => { await gate.promise; return readingAnswer() }
  return { gate, start: () => startPackage({ ...over, exec }) }
}

async function startReading(host: Host, leaf: string, event = 'agent_settled') {
  host.setLeaf(leaf)
  await host.fire(event, { aborted: false })
}

describe('after /priority-off a stop does nothing (Pi)', () => {
  test('both stop events make no process, store, appendEntry, status, widget, or overlay call, and ask for no redraw', async () => {
    const host = await startPackage()
    await host.runCommand('priority-on')
    await stopAndRead(host, 'L1')
    await host.runCommand('priority-off')
    await settle()
    const before = { exec: host.execCalls.length, entries: host.entries.length, writes: spy.writes.length, statuses: host.statuses.length, widgets: host.widgets.length, overlays: host.overlays.length, renders: host.overlays[0]?.renderRequests }
    for (const [leaf, event] of [['L2', 'agent_settled'], ['L3', 'session_stop'], ['L4', 'agent_settled']] as const) {
      host.setLeaf(leaf)
      await host.fire(event, { aborted: false })
    }
    await settle()
    vi.advanceTimersByTime(FRAME_MS * 5)
    expect(host.execCalls.length, 'no process call').toBe(before.exec)
    expect(host.entries.length, 'no appendEntry').toBe(before.entries)
    expect(spy.writes.length, 'no store write: no pending record for a stop that is not read').toBe(before.writes)
    expect(host.statuses.length, 'no status call').toBe(before.statuses)
    expect(host.widgets.length, 'no widget call').toBe(before.widgets)
    expect(host.overlays.length, 'no overlay opened').toBe(before.overlays)
    expect(host.overlays[0]?.renderRequests, 'no redraw of the closed overlay').toBe(before.renders)
    expect(await pendingKeys(), 'no pending record').toEqual([])
  })

  test('a reader that was never on, and one that is off again, give the same silence', async () => {
    const host = await startPackage()
    await host.runCommand('priority-on')
    await host.runCommand('priority-off')
    const before = { exec: host.execCalls.length, writes: spy.writes.length, statuses: host.statuses.length, overlays: host.overlays.length }
    await startReading(host, 'L1')
    await settle()
    expect(host.execCalls.length).toBe(before.exec)
    expect(spy.writes.length).toBe(before.writes)
    expect(host.statuses.length).toBe(before.statuses)
    expect(host.overlays.length).toBe(before.overlays)
    expect(host.entries).toEqual([])
  })
})

describe('after /priority-off a stop does nothing (OMP)', () => {
  test('a session_stop makes no process, store, appendEntry, status, widget, or modal call', async () => {
    asOmp()
    const host = await startPackage({ handle: 'omp-modal' })
    await host.runCommand('priority-on')
    await stopAndRead(host, 'L1', 'session_stop')
    await host.pressShortcut(OMP_KEY)
    await host.runCommand('priority-off')
    await settle()
    const before = { exec: host.execCalls.length, entries: host.entries.length, writes: spy.writes.length, statuses: host.statuses.length, widgets: host.widgets.length, overlays: host.overlays.length, renders: host.overlays[0]?.renderRequests }
    await startReading(host, 'L2', 'session_stop')
    await startReading(host, 'L3', 'agent_settled')
    await settle()
    vi.advanceTimersByTime(FRAME_MS * 5)
    expect(host.execCalls.length, 'no process call').toBe(before.exec)
    expect(host.entries.length, 'no appendEntry').toBe(before.entries)
    expect(spy.writes.length, 'no store write').toBe(before.writes)
    expect(host.statuses.length, 'no status call').toBe(before.statuses)
    expect(host.widgets.length, 'no widget call').toBe(before.widgets)
    expect(host.overlays.length, 'no modal opened').toBe(before.overlays)
    expect(host.overlays[0]?.renderRequests, 'no redraw of the closed modal').toBe(before.renders)
  })
})

describe('a reading that runs when /priority-off arrives (Pi)', () => {
  test('finishes and is saved, and the pane neither opens again nor redraws', async () => {
    const { gate, start } = gated()
    const host = await start()
    await host.runCommand('priority-on')
    await startReading(host, 'L1')
    await until(() => host.execCalls.length === 1, 'the reading runs')
    await host.runCommand('priority-off')
    const overlay = host.overlays[0]
    const before = { renders: overlay?.renderRequests, overlays: host.overlays.length, hides: overlay?.hideCount }
    gate.resolve()
    await until(() => host.entriesOf('priority.reading').length === 1, 'the running reading is saved')
    await settle()
    expect(host.entriesOf('priority.reading')[0]).toMatchObject({ n: 1, state: 'done' })
    expect(host.overlays.length, 'no pane opened for the finished reading').toBe(before.overlays)
    expect(host.live(), 'no live pane').toBeUndefined()
    expect(overlay?.renderRequests, 'the closed pane is not redrawn when the reading ends').toBe(before.renders)
    expect(overlay?.hideCount, 'the pane is not hidden a second time').toBe(before.hides)
    expect(await pendingKeys(), 'the saved reading cleared its record').toEqual([])
  })

  test('the running indicator does not redraw the closed pane while the reading still runs', async () => {
    const { gate, start } = gated()
    const host = await start()
    await host.runCommand('priority-on')
    await startReading(host, 'L1')
    await until(() => host.execCalls.length === 1, 'the reading runs')
    await host.runCommand('priority-off')
    const overlay = host.overlays[0]
    const renders = overlay?.renderRequests
    vi.advanceTimersByTime(FRAME_MS * 4)
    expect(overlay?.renderRequests, 'a closed pane gets no frame redraw').toBe(renders)
    expect(host.overlays.length).toBe(1)
    gate.resolve()
    await until(() => host.entriesOf('priority.reading').length === 1, 'the reading is saved')
  })

  test('a waiting stop is dropped with its pending record: no second reading, no second process call, and the record is gone', async () => {
    const { gate, start } = gated()
    const host = await start()
    await host.runCommand('priority-on')
    await startReading(host, 'L1')
    await until(() => host.execCalls.length === 1, 'the first reading runs')
    await startReading(host, 'L2')
    await until(async () => true, 'a turn')
    expect((await pendingKeys()).length, 'the running stop and the waiting stop are both pending').toBe(2)
    await host.runCommand('priority-off')
    gate.resolve()
    await until(() => host.entriesOf('priority.reading').length === 1, 'the running reading is saved')
    await settle()
    expect(host.execCalls.length, 'the waiting stop ran no process').toBe(1)
    expect(host.entriesOf('priority.reading').length, 'the waiting stop got no reading').toBe(1)
    expect(await storedReadings(), 'the store holds the one reading').toHaveLength(1)
    expect(await pendingKeys(), 'the waiting stop is no longer pending').toEqual([])
    expect(spy.writes.filter((w) => w.startsWith('delete:pending:')).length, 'both pending records were deleted').toBe(2)
  })
})

describe('a reading that runs when /priority-off arrives (OMP)', () => {
  test('finishes and is saved with no modal and no card on the widget surface, and a waiting stop is dropped with its record', async () => {
    asOmp()
    const { gate, start } = gated({ handle: 'omp-modal' })
    const host = await start()
    await host.runCommand('priority-on')
    await startReading(host, 'L1', 'session_stop')
    await until(() => host.execCalls.length === 1, 'the reading runs')
    await startReading(host, 'L2', 'session_stop')
    expect((await pendingKeys()).length, 'two pending stops').toBe(2)
    await host.runCommand('priority-off')
    const widgets = host.widgets.length
    gate.resolve()
    await until(() => host.entriesOf('priority.reading').length === 1, 'the running reading is saved')
    await settle()
    expect(host.overlays.length, 'no modal opened').toBe(0)
    expect(host.execCalls.length, 'the waiting stop ran no process').toBe(1)
    expect(host.entriesOf('priority.reading').length).toBe(1)
    expect(await pendingKeys(), 'no pending record').toEqual([])
    expect(latestWidget(host, KEY)?.content, 'the live widget stays cleared').toBeUndefined()
    expect(host.widgets.slice(widgets).filter((w) => w.key === KEY && w.content !== undefined), 'no card drawn on the live widget after off').toEqual([])
  })
})

describe('/priority-off closes what is open', () => {
  test('Pi: the overlay is hidden once through handle.hide(), and the priority-reader status line is cleared', async () => {
    const host = await startPackage()
    await host.runCommand('priority-on')
    await stopAndRead(host, 'L1')
    await until(() => statusesOf(host).at(-1)?.text?.includes('ready') === true, 'the done status')
    const overlay = host.overlays[0]
    const statuses = statusesOf(host).length
    await host.runCommand('priority-off')
    expect(overlay?.hideCount, 'handle.hide() once').toBe(1)
    expect(overlay?.closeCount, 'Pi has hide(), not close()').toBe(0)
    expect(overlay?.closed).toBe(true)
    expect(host.live(), 'no live overlay').toBeUndefined()
    expect(statusesOf(host).length, 'one status call at /priority-off').toBeGreaterThan(statuses)
    expect(statusesOf(host).at(-1)?.text, 'the status line is cleared').toBeUndefined()
  })

  test('Pi: /priority-off with the pane already hidden by esc does not hide it again', async () => {
    const host = await startPackage()
    await host.runCommand('priority-on')
    host.live()?.component.handleInput('\x1b')
    host.live()?.component.handleInput('\x1b')
    const overlay = host.overlays[0]
    expect(overlay?.hideCount).toBe(1)
    await host.runCommand('priority-off')
    expect(overlay?.hideCount, 'no second hide() on a pane that is gone').toBe(1)
    expect(statusesOf(host).at(-1)?.text).toBeUndefined()
  })

  test('OMP: an open modal is closed through close(), and the widget and the status line are cleared', async () => {
    asOmp()
    const host = await startPackage({ handle: 'omp-modal' })
    await host.runCommand('priority-on')
    await stopAndRead(host, 'L1', 'session_stop')
    await until(() => statusesOf(host).at(-1)?.text?.includes('ready') === true, 'the done status')
    await host.pressShortcut(OMP_KEY)
    const overlay = host.overlays[0]
    expect(latestWidget(host, KEY)?.content, 'the widget shows the live state while on').toBeDefined()
    await host.runCommand('priority-off')
    expect(overlay?.closeCount, 'close() once').toBe(1)
    expect(overlay?.closed).toBe(true)
    expect(host.live(), 'no live modal').toBeUndefined()
    expect(latestWidget(host, KEY)?.content, 'the live widget is cleared').toBeUndefined()
    expect(statusesOf(host).at(-1)?.text, 'the status line is cleared').toBeUndefined()
  })

  test('OMP: /priority-off with no modal open still clears the widget and the status line, and opens no modal', async () => {
    asOmp()
    const host = await startPackage({ handle: 'omp-modal' })
    await host.runCommand('priority-on')
    await stopAndRead(host, 'L1', 'session_stop')
    await host.runCommand('priority-off')
    expect(host.overlays.length).toBe(0)
    expect(latestWidget(host, KEY)?.content).toBeUndefined()
    expect(statusesOf(host).at(-1)?.text).toBeUndefined()
  })
})

describe('a failed reading', () => {
  const failures: [string, ExecFn][] = [
    ['a command that exits 1', async () => ({ stdout: '', stderr: 'bad session file: /x.jsonl\n', code: 1 })],
    ['a command that throws', async () => { throw new Error('spawn uv ENOENT') }],
  ]

  test.each(failures)('Pi, %s: stops the running indicator and its frame redraws, and raises no warning toast', async (_name, fail) => {
    const gate = Promise.withResolvers<void>()
    const host = await startPackage({ exec: async (call) => { await gate.promise; return fail(call) } })
    await host.runCommand('priority-on')
    await startReading(host, 'L1')
    await until(() => hasFrame(header(host)), 'an indicator frame in the header')
    const overlay = host.overlays[0]
    const requests = overlay?.renderRequests ?? 0
    vi.advanceTimersByTime(FRAME_MS * 2)
    expect(overlay?.renderRequests, 'the indicator redraws while the reading runs').toBeGreaterThan(requests)
    gate.resolve()
    await until(() => host.entriesOf('priority.reading').length === 1, 'the failed reading is saved')
    await settle()
    expect(host.entriesOf('priority.reading')[0]).toMatchObject({ n: 1, state: 'failed' })
    expect(hasFrame(header(host)), 'no indicator frame in the header after the failure').toBe(false)
    expect(header(host)).not.toContain('running')
    const after = overlay?.renderRequests ?? 0
    vi.advanceTimersByTime(FRAME_MS * 10)
    expect(overlay?.renderRequests, 'no frame redraw after the failed reading is saved').toBe(after)
    expect(statusesOf(host).at(-1)?.text, 'the status line says failed, not running').toMatch(/failed/)
    expect(host.notices.filter((n) => n.type === 'warning'), 'no warning toast').toEqual([])
  })

  test('OMP: stops the running widget and its frame redraws, and raises no warning toast', async () => {
    asOmp()
    const gate = Promise.withResolvers<void>()
    const host = await startPackage({ handle: 'omp-modal', exec: async () => { await gate.promise; return { stdout: '', stderr: 'bad session file\n', code: 1 } } })
    await host.runCommand('priority-on')
    await startReading(host, 'L1', 'session_stop')
    await until(() => statusesOf(host).at(-1)?.text?.includes('running') === true, 'the running status')
    const widgets = host.widgets.length
    vi.advanceTimersByTime(FRAME_MS * 2)
    expect(host.widgets.length, 'the widget indicator redraws while the reading runs').toBeGreaterThan(widgets)
    gate.resolve()
    await until(() => host.entriesOf('priority.reading').length === 1, 'the failed reading is saved')
    await settle()
    expect(host.entriesOf('priority.reading')[0]).toMatchObject({ state: 'failed' })
    const after = host.widgets.length
    vi.advanceTimersByTime(FRAME_MS * 10)
    expect(host.widgets.length, 'no widget redraw after the failed reading is saved').toBe(after)
    expect(statusesOf(host).at(-1)?.text).toMatch(/failed/)
    expect(host.notices.filter((n) => n.type === 'warning'), 'no warning toast').toEqual([])
  })
})
