// RED support for the Pi package tests: a fake `pi` and `ctx` that record every call, fire events, and hold session entries.
// Shapes follow Pi 1.6 (types.d.ts of pi-coding-agent) and probe-record.md: exec gives { stdout, stderr, code, killed },
// an OMP overlay handle has no focus(), and `custom()` gives no handle in RPC mode. Nothing here starts a process or a model call.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { vi } from 'vitest'

// The settings file lives under HOME. One HOME for the test file, because a module may read it at load.
export const HOME = mkdtempSync(join(tmpdir(), 'priority-pi-red-'))
process.env.HOME = HOME

export const SETTINGS = { priority_dev_dir: '/work/priority-dev', program: 'probes/programs/d1.json', timeout_seconds: 120 }
export const SESSION_FILE = '/home/me/.pi/agent/sessions/S-pi-1.jsonl'

export function writeSettings(value: Record<string, unknown> | null) {
  const dir = join(HOME, '.config', 'cobuilder-priority')
  rmSync(dir, { recursive: true, force: true })
  if (value === null) return
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'settings.json'), JSON.stringify(value))
}

let sequence = 0

// Loads one module of the package at run time. A module that GREEN has not written fails on an assertion that names it.
export async function load<T = any>(file: string): Promise<T> {
  const url = new URL(`../${file}`, import.meta.url)
  url.searchParams.set('red', String(++sequence))
  try {
    return await vi.importActual<T>(url.href)
  } catch (error) {
    return assert.fail(`the module ${file} must exist and load: ${String(error)}`)
  }
}

function after(ms: number): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>()
  setTimeout(resolve, ms)
  return promise
}

// Gives the host's unawaited work time to run: each round is one macrotask.
export async function until(check: () => boolean, what: string, rounds = 200) {
  for (let i = 0; i < rounds && !check(); i++) await after(0)
  assert.ok(check(), `waited for: ${what}`)
}

export const settle = () => after(10)

export async function within<T>(ms: number, work: Promise<T>, what: string): Promise<T> {
  const late = Promise.withResolvers<never>()
  const timer = setTimeout(() => late.reject(new Error(`${what} did not return in ${ms} ms`)), ms)
  try {
    return await Promise.race([work, late.promise])
  } finally {
    clearTimeout(timer)
  }
}

export type ExecCall = { command: string; args: string[]; options: Record<string, any> }
export type ExecAnswer = { stdout: string; stderr?: string; code?: number; killed?: boolean }
export type ExecFn = (call: ExecCall) => ExecAnswer | Promise<ExecAnswer>

export const DIGEST = { ran: 'The agent edited the pane.', result: 'Two tests fail.', open_items: ['Which key?'], decisions: [] }

// What `priority read` prints for a turn-end stop (03-program-design, "reading/read_session.py").
export const printed = (over: Record<string, unknown> = {}) => ({
  host: 'pi',
  dialect: 'pi',
  score_holds: false,
  session_id: 'S-pi-1',
  leaf_id: 'L1',
  stop_kind: 'turn_end',
  brief: 'digest-current',
  digest: DIGEST,
  digest_abstain: null,
  status: 'waiting_answer',
  needs_human: true,
  priority: 'P2',
  steps: [{ kind: 'reply', text: 'Run the tests first.' }],
  abstain: null,
  ...over,
})

export const readingAnswer = (over: Record<string, unknown> = {}): ExecAnswer => ({ stdout: JSON.stringify(printed(over)) })

// How the fake host answers `ctx.ui.custom`: Pi gives a handle with focus(), OMP a handle without it, RPC mode no handle.
// 'omp-modal' is the OMP 19.3 handle of E6-host-differences.md: closed, close(), and isFocused() only, and the overlay takes the keys.
export type HandleMode = 'pi' | 'omp' | 'omp-modal' | 'none'

export type Overlay = {
  options: Record<string, any>
  component: any
  focusCount: number
  unfocusCount: number
  hideCount: number
  closeCount: number
  hiddenCalls: boolean[]
  renderRequests: number
  closed: boolean
  hidden: boolean
  // What isFocused() answers when a test plays Pi moving the focus to another component (a click in the editor). Undefined: the counts decide.
  hostFocused?: boolean
}

export type Host = ReturnType<typeof makeHost>

export function makeHost(o: { handle?: HandleMode; exec?: ExecFn; leaf?: string } = {}) {
  const mode: HandleMode = o.handle ?? 'pi'
  const handlers = new Map<string, ((event: any, ctx: any) => unknown)[]>()
  const commands = new Map<string, { handler(args: string, ctx: any): unknown }>()
  const shortcuts = new Map<string, { handler(ctx: any): unknown }>()
  const tools = new Map<string, any>()
  const entries: { type: 'custom'; customType: string; data: any; id: string }[] = []
  const execCalls: ExecCall[] = []
  const statuses: { key: string; text: string | undefined }[] = []
  const widgets: { key: string; content: unknown; options?: unknown }[] = []
  const notices: { message: string; type?: string }[] = []
  const selects: { title: string; options: string[] }[] = []
  const overlays: Overlay[] = []
  const state = { leaf: o.leaf ?? 'L1', exec: o.exec ?? (() => readingAnswer()) }

  async function custom(factory: any, options: Record<string, any> = {}) {
    if (mode === 'none') return undefined
    const { promise, resolve } = Promise.withResolvers<unknown>()
    const overlay: Overlay = { options, component: null, focusCount: 0, unfocusCount: 0, hideCount: 0, closeCount: 0, hiddenCalls: [], renderRequests: 0, closed: false, hidden: false }
    const done = (result?: unknown) => {
      if (overlay.closed) return
      overlay.closed = true
      resolve(result)
    }
    const tui = { requestRender: () => { overlay.renderRequests++ } }
    overlay.component = await factory(tui, { fg: (_c: string, t: string) => t, bold: (t: string) => t }, {}, done)
    const handle: Record<string, unknown> = mode === 'omp-modal' ? {
      closed: promise,
      close: () => { overlay.closeCount++; done(undefined) },
      isFocused: () => !overlay.closed,
    } : {
      // Pi sets component.focused = false inside unfocus() and hide(), in the middle of setFocusInternal, and only when the component has a `focused` property.
      unfocus: () => { overlay.unfocusCount++; if ('focused' in overlay.component) overlay.component.focused = false },
      hide: () => { overlay.hideCount++; if ('focused' in overlay.component) overlay.component.focused = false; done(undefined) },
      setHidden: (hidden: boolean) => { overlay.hiddenCalls.push(hidden); overlay.hidden = hidden },
      isHidden: () => overlay.hidden,
      isFocused: () => overlay.hostFocused ?? overlay.focusCount > overlay.unfocusCount,
      getBounds: () => undefined,
    }
    if (mode === 'pi') handle.focus = () => { overlay.focusCount++ }
    overlays.push(overlay)
    options.onHandle?.(handle)
    return promise
  }

  const ctx = {
    mode: 'tui',
    hasUI: true,
    cwd: '/work/app',
    sessionManager: {
      getSessionId: () => 'S-pi-1',
      getSessionFile: (): string | undefined => SESSION_FILE,
      getLeafId: () => state.leaf,
      getBranch: () => entries,
    },
    ui: {
      custom,
      setStatus: (key: string, text: string | undefined) => { statuses.push({ key, text }) },
      setWidget: (key: string, content: unknown, options?: unknown) => { widgets.push({ key, content, options }) },
      notify: (message: string, type?: string) => { notices.push({ message, type }) },
      select: async (title: string, options: string[]) => { selects.push({ title, options }); return undefined },
      input: async () => undefined,
      setEditorText: () => undefined,
      getEditorText: () => '',
    },
  }

  const pi = {
    on(event: string, handler: (event: any, ctx: any) => unknown) {
      handlers.set(event, [...(handlers.get(event) ?? []), handler])
      return () => undefined
    },
    registerCommand(name: string, options: { handler(args: string, ctx: any): unknown }) { commands.set(name, options) },
    registerShortcut(name: string, options: { handler(ctx: any): unknown }) { shortcuts.set(name, options) },
    registerTool(tool: any) { tools.set(tool.name, tool) },
    appendEntry(customType: string, data?: unknown) { entries.push({ type: 'custom', customType, data, id: `E${entries.length + 1}` }) },
    sendUserMessage: async () => undefined,
    async exec(command: string, args: string[], options: Record<string, any> = {}) {
      const call = { command, args: [...args], options: { ...options } }
      execCalls.push(call)
      const answer = await state.exec(call)
      return { stdout: answer.stdout, stderr: answer.stderr ?? '', code: answer.code ?? 0, killed: answer.killed ?? false }
    },
  }

  return {
    pi,
    ctx,
    handlers,
    commands,
    shortcuts,
    tools,
    entries,
    execCalls,
    statuses,
    widgets,
    notices,
    selects,
    overlays,
    setLeaf(leaf: string) { state.leaf = leaf },
    setExec(exec: ExecFn) { state.exec = exec },
    entriesOf: (type: string) => entries.filter((e) => e.customType === type).map((e) => e.data),
    live: () => overlays.filter((v) => !v.closed && !v.hidden).at(-1),
    async fire(name: string, event: Record<string, unknown> = {}) {
      const registered = handlers.get(name) ?? []
      assert.ok(registered.length > 0, `${name} has a registered handler`)
      for (const handler of registered) await handler({ type: name, ...event }, ctx)
    },
    async runCommand(name: string, args = '') {
      const command = commands.get(name)
      assert.ok(command, `/${name} is registered`)
      await within(1000, Promise.resolve(command.handler(args, ctx)), `/${name} (the handler must return while the pane stays open)`)
    },
    async pressShortcut(name: string) {
      const shortcut = shortcuts.get(name)
      assert.ok(shortcut, `${name} is registered`)
      await within(1000, Promise.resolve(shortcut.handler(ctx)), name)
    },
  }
}

// Loads the package entry, runs it on a fresh fake host, and writes the settings file the tests expect.
export async function startPackage(o: Parameters<typeof makeHost>[0] = {}, settings: Record<string, unknown> | null = SETTINGS) {
  writeSettings(settings)
  const host = makeHost(o)
  const mod = await load<{ default?: unknown }>('index.ts')
  assert.equal(typeof mod.default, 'function', 'index.ts default-exports the extension function')
  await (mod.default as (pi: unknown) => unknown)(host.pi)
  return host
}

// One stop of the session: a new leaf id, the stop event, and a wait until the reading is saved.
export async function stopAndRead(host: Host, leaf: string, event = 'agent_settled') {
  const before = host.entriesOf('priority.reading').length
  host.setLeaf(leaf)
  await host.fire(event, { aborted: false })
  await until(() => host.entriesOf('priority.reading').length > before, `a priority.reading entry for leaf ${leaf}`)
}
