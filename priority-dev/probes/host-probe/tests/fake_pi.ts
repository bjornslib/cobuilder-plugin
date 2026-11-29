import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { vi } from 'vitest'
import type { ExtensionAPI } from '../index'

export type ProbeLine = {
  at: string
  host: 'pi' | 'omp'
  kind: string
  event: string
  turn?: number
  sessionId?: string
  leafId?: string
  detail?: Record<string, unknown>
}
export type LogLine = (line: Omit<ProbeLine, 'at' | 'host'>) => void
export type HostProbe = (pi: ExtensionAPI) => void
export type HoldCall = (
  call: { toolName: string; input: unknown },
  mode: 'hold' | 'pass' | 'off',
) => Promise<{ block: true; reason: string } | { result: unknown } | undefined>

export interface FakeComponent {
  render(width: number): string[]
  handleInput(data: string): void
  dispose?(): void
}
export interface OverlayHandle {
  focus(): void
  setHidden(hidden: boolean): void
}
export interface OverlayOptions {
  overlay?: boolean
  overlayOptions?: { anchor?: string; nonCapturing?: boolean }
  onHandle?(handle: OverlayHandle): void
}
export interface Overlay {
  component: FakeComponent
  options: OverlayOptions
  handle: OverlayHandle
  done(result?: unknown): void
  focusCount: number
  hidden: boolean[]
  readonly closed: boolean
}
export interface FakeContext {
  mode: 'tui'
  hasUI: boolean
  ui: { custom(factory: CustomFactory, options?: OverlayOptions): Promise<unknown> }
}
type CustomFactory = (
  tui: { requestRender(): void },
  theme: { fg(colour: string, text: string): string; bold(text: string): string },
  keybindings: Record<string, unknown>,
  done: (result?: unknown) => void,
) => FakeComponent | Promise<FakeComponent>
type Handler = (event: Record<string, unknown>, ctx: FakeContext) => unknown
type Command = { handler(args: string, ctx: FakeContext): unknown }
type Shortcut = { handler(ctx: FakeContext): unknown }
type Tool = { name: string; execute(id: string, params: unknown, signal: undefined, update: undefined, ctx: FakeContext): unknown }

export interface FakePi {
  pi: ExtensionAPI
  ctx: FakeContext
  handlers: Map<string, Handler[]>
  commands: Map<string, Command>
  shortcuts: Map<string, Shortcut>
  tools: Map<string, Tool>
  overlays: Overlay[]
  setCustomError(error: Error | undefined): void
  fire(eventName: string, event?: Record<string, unknown>): Promise<unknown[]>
  runCommand(args: string, name?: string): Promise<unknown>
  pressShortcut(name?: string): Promise<unknown>
  executeTool(name: string, params: unknown): Promise<unknown>
}

let moduleSequence = 0

// RED intentionally exercises module-loading boundaries, so a static import cannot turn a missing module into an assertion.
export async function loadProbe<T>(file: string): Promise<T> {
  const url = new URL(`../${file}`, import.meta.url)
  url.searchParams.set('red', String(++moduleSequence))
  try {
    return await vi.importActual<T>(url.href)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    assert.fail(`Probe module ${file} must load in the fake host: ${message}`)
  }
}

export async function loadHostProbe(): Promise<HostProbe> {
  const module = await loadProbe<{ default?: unknown }>('index.ts')
  assert.equal(typeof module.default, 'function', 'index.ts default-exports the probe extension')
  return module.default as HostProbe
}

export async function loadProbeLog(): Promise<LogLine> {
  const module = await loadProbe<{ logLine?: unknown }>('probe_log.ts')
  assert.equal(typeof module.logLine, 'function', 'probe_log.ts exports logLine')
  return module.logLine as LogLine
}

export async function loadHoldCall(): Promise<HoldCall> {
  const module = await loadProbe<{ holdCall?: unknown }>('question_hold.ts')
  assert.equal(typeof module.holdCall, 'function', 'question_hold.ts exports holdCall')
  return module.holdCall as HoldCall
}

export async function makeProbeDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'host-probe-red-'))
}

function isProbeLine(value: unknown): value is ProbeLine {
  if (!value || typeof value !== 'object') return false
  return 'at' in value && typeof value.at === 'string'
    && 'host' in value && (value.host === 'pi' || value.host === 'omp')
    && 'kind' in value && typeof value.kind === 'string'
    && 'event' in value && typeof value.event === 'string'
}

export async function readProbeLines(dir = process.env.HOST_PROBE_DIR): Promise<ProbeLine[]> {
  assert.ok(dir, 'HOST_PROBE_DIR is set for the probe log')
  let text = ''
  try {
    text = await readFile(join(dir, 'probe.jsonl'), 'utf8')
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'ENOENT') throw error
  }
  return text.split('\n').filter(Boolean).map((line) => {
    const value: unknown = JSON.parse(line)
    assert.ok(isProbeLine(value), 'each log line has at, host, kind, and event')
    return value
  })
}

export async function until(check: () => boolean, rounds = 50): Promise<boolean> {
  for (let i = 0; i < rounds; i++) {
    if (check()) return true
    await Promise.resolve()
  }
  return check()
}

export function trackSettlement(promise: Promise<unknown>): () => boolean {
  let settled = false
  void promise.then(() => { settled = true }, () => { settled = true })
  return () => settled
}

export function makeFakePi(): FakePi {
  const handlers = new Map<string, Handler[]>()
  const commands = new Map<string, Command>()
  const shortcuts = new Map<string, Shortcut>()
  const tools = new Map<string, Tool>()
  const overlays: Overlay[] = []
  let customError: Error | undefined

  const custom = async (factory: CustomFactory, options: OverlayOptions = {}): Promise<unknown> => {
    if (customError) throw customError
    const { promise, resolve } = Promise.withResolvers<unknown>()
    let closed = false
    const done = (result?: unknown) => {
      if (closed) return
      closed = true
      resolve(result)
    }
    const component = await factory(
      { requestRender: () => undefined },
      { fg: (_colour, text) => text, bold: (text) => text },
      {},
      done,
    )
    const overlay: Overlay = {
      component,
      options,
      focusCount: 0,
      hidden: [],
      get closed() { return closed },
      handle: {
        focus: () => { overlay.focusCount++ },
        setHidden: (hidden) => { overlay.hidden.push(hidden) },
      },
      done,
    }
    overlays.push(overlay)
    options.onHandle?.(overlay.handle)
    return promise
  }
  const ctx: FakeContext = { mode: 'tui', hasUI: true, ui: { custom } }

  const pi = {
    on(event: string, handler: Handler) {
      handlers.set(event, [...(handlers.get(event) ?? []), handler])
      return () => handlers.set(event, (handlers.get(event) ?? []).filter((h) => h !== handler))
    },
    registerCommand(name: string, options: Command) { commands.set(name, options) },
    registerShortcut(name: string, options: Shortcut) { shortcuts.set(name, options) },
    registerTool(tool: Tool) { tools.set(tool.name, tool) },
  }

  return {
    // The fake deliberately supplies only the minimal host surface used by the probe.
    pi: pi as unknown as ExtensionAPI,
    ctx,
    handlers,
    commands,
    shortcuts,
    tools,
    overlays,
    setCustomError(error) { customError = error },
    async fire(eventName, event = {}) {
      const registered = handlers.get(eventName) ?? []
      assert.ok(registered.length > 0, `${eventName} has a registered handler`)
      const outcomes: unknown[] = []
      for (const handler of registered) outcomes.push(await handler({ type: eventName, ...event }, ctx))
      return outcomes
    },
    async runCommand(args, name = 'host-probe') {
      const command = commands.get(name)
      assert.ok(command, `/${name} is registered`)
      return command.handler(args, ctx)
    },
    async pressShortcut(name = 'alt+p') {
      const shortcut = shortcuts.get(name)
      assert.ok(shortcut, `${name} is registered`)
      return shortcut.handler(ctx)
    },
    async executeTool(name, params) {
      const tool = tools.get(name)
      assert.ok(tool, `${name} is registered as a tool`)
      assert.equal(typeof tool.execute, 'function', `${name} has an execute function`)
      return tool.execute('probe-call', params, undefined, undefined, ctx)
    },
  }
}
