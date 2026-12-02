// RED support for slice 13: the actions of the pane (select, send, edit, mark, note, open) on the fake Pi and OMP hosts of fake_pi.ts.
// fake_pi.ts is slice 12's file, so the recorders that it lacks (sendUserMessage, input, setEditorText, select) are patched here, on the objects
// of one host, before the package loads. The package calls `pi.sendUserMessage(...)` and `ctx.ui.input(...)` when a key is pressed.
import assert from 'node:assert/strict'
import { DIGEST, SETTINGS, load, makeHost, readingAnswer, settle, stopAndRead, until, writeSettings } from './fake_pi'
import type { ExecFn, HandleMode, Host } from './fake_pi'
import { draftOf } from '../../../core/cards_generation/draft_text'
import { flat, goldens, inner } from './pane_support'
import type { GoldenCase } from './pane_support'

export const ESC = '\x1b'
export const UP = '\x1b[A'
export const DOWN = '\x1b[B'
export const ENTER = '\r'
export const SPACE = ' '
export const OMP_KEY = 'alt+shift+r'

// The steps of the `turn-end` golden reading: a reply, a continue_until, and a decide question with the options `$.store` and `a JSONL file`.
export const TURN = goldens().find((g) => g.name === 'turn-end') as GoldenCase
export const TURN_STEPS = TURN.reading.result.steps as Record<string, any>[]
export const DECIDE = 2

// The draft that the core gives for a selection. The tests never write the draft text by hand.
export const draftText = (steps: Record<string, any>[], selected: number[], picks: Record<string, string[]> = {}, other: Record<string, string> = {}) =>
  draftOf(steps, selected, picks, other).text

// What the fake `uv run priority read` prints: the k-th read of a host has the digest line "Ran number <k>.", so two cards differ in their text.
export function execFor(steps: unknown[], over: (k: number) => Record<string, unknown> = () => ({})): ExecFn {
  let k = 0
  return () => readingAnswer({ steps, digest: { ...DIGEST, ran: `Ran number ${++k}.`, result: `Result number ${k}.` }, ...over(k) })
}

export type MenuStep = (title: string, options: string[]) => string | undefined

export type Recorder = {
  sent: unknown[][]
  inputs: unknown[][]
  edits: string[]
  // The answers that ctx.ui.input gives, in order. An empty list means the person cancels (undefined).
  answers: (string | undefined)[]
  // The choices that ctx.ui.select gives, in order. An empty list means the person closes the menu (undefined).
  menu: MenuStep[]
}

// Patches the recorders into one host. Call it before the package loads.
export function instrument(host: Host): Recorder {
  const rec: Recorder = { sent: [], inputs: [], edits: [], answers: [], menu: [] }
  const pi = host.pi as Record<string, unknown>
  const ui = host.ctx.ui as Record<string, unknown>
  pi.sendUserMessage = async (...args: unknown[]) => { rec.sent.push(args) }
  ui.input = async (...args: unknown[]) => { rec.inputs.push(args); return rec.answers.shift() }
  ui.setEditorText = (text: string) => { rec.edits.push(text) }
  ui.select = async (title: string, options: string[]) => { host.selects.push({ title, options }); return rec.menu.shift()?.(title, options) }
  return rec
}

// A choice of the select menu: the first option that matches.
export const choose = (pattern: RegExp): MenuStep => (_title, options) => options.find((o) => pattern.test(o))

// Takes the editor away, as in a host that has no prompt box.
export function removeEditor(host: Host) {
  const ui = host.ctx.ui as Record<string, unknown>
  delete ui.setEditorText
  delete ui.getEditorText
}

export type StartOptions = { handle?: HandleMode; steps?: unknown[]; exec?: ExecFn; entries?: Entry[] }
export type Entry = { type: 'custom'; customType: string; data: unknown; id: string }

export const entry = (customType: string, data: unknown, id = `P${Math.random().toString(36).slice(2, 8)}`): Entry => ({ type: 'custom', customType, data, id })

// Loads the package on a fake host that already holds `entries` (the session file of a host that reloads).
export async function boot(host: Host, settings: Record<string, unknown> | null = SETTINGS) {
  writeSettings(settings)
  const mod = await load<{ default?: unknown }>('index.ts')
  assert.equal(typeof mod.default, 'function', 'index.ts default-exports the extension function')
  await (mod.default as (pi: unknown) => unknown)(host.pi)
}

export async function start(o: StartOptions = {}) {
  const host = makeHost({ handle: o.handle, exec: o.exec ?? execFor(o.steps ?? TURN_STEPS) })
  const rec = instrument(host)
  host.entries.push(...(o.entries ?? []))
  await boot(host)
  return { host, rec }
}

// The reader on, one reading saved, and the pane or the modal open with the focus.
export async function withReading(o: StartOptions & { omp?: boolean } = {}) {
  const started = await start({ ...o, handle: o.handle ?? (o.omp ? 'omp-modal' : 'pi') })
  const { host } = started
  await host.runCommand('priority-on')
  await stopAndRead(host, 'L1', o.omp ? 'session_stop' : 'agent_settled')
  if (o.omp) await host.pressShortcut(OMP_KEY)
  await until(() => host.live() !== undefined, 'an open pane')
  return started
}

export const lines = (host: Host): string[] => (host.live()?.component.render(60) ?? []) as string[]
export const text = (host: Host): string => flat(lines(host))
export const keyRow = (host: Host): string => inner(lines(host)[1] ?? '')

// Presses keys one after one in the open pane, and gives the host's unawaited work time to run after each.
export async function press(host: Host, ...keys: string[]): Promise<void> {
  for (const key of keys) {
    const live = host.live()
    assert.ok(live, `an open pane to press ${JSON.stringify(key)} in`)
    live.component.handleInput(key)
    await settle()
  }
}

export const marks = (host: Host) => host.entriesOf('priority.mark') as { sessionId: string; n: number; mark: Record<string, any> }[]

type WidgetFactory = (tui: { requestRender(): void }, theme: { fg(c: string, t: string): string; bold(t: string): string }) => { render(width: number): string[] }

// The lines of the newest content of one widget key. A content of undefined removes the widget.
export function widgetLines(host: Host, key: string): string[] {
  const latest = host.widgets.filter((w) => w.key === key).at(-1)?.content
  if (Array.isArray(latest)) return latest.map(String)
  if (typeof latest !== 'function') return []
  return (latest as WidgetFactory)({ requestRender: () => undefined }, { fg: (_c, t) => t, bold: (t) => t }).render(80)
}

// The text on the whole widget surface: the newest content of every key.
export function surface(host: Host): string {
  const keys = [...new Set(host.widgets.map((w) => w.key))]
  return flat(keys.flatMap((key) => widgetLines(host, key)))
}

export const BAND = 'priority-notify'
export const STATUS = 'priority-reader'
export const statusNow = (host: Host) => host.statuses.filter((s) => s.key === STATUS).at(-1)?.text
