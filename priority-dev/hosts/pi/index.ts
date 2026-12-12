// The entry of the Pi package, for Pi (`pi install`) and for OMP (`omp plugin link`). It wires the three commands, the focus shortcut,
// the stop events, the core queue, and the pane. The card text comes from the core, and the drawing is in reader_pane.ts.
import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { actForReading } from './core/cards_generation/act_state'
import { createReaderQueue, readingsKey } from './core/queue_reader/reader_queue'
import type { QueueEvent } from './core/queue_reader/reader_queue'
import type { Reading } from './core/cards_generation/reading'
import { enginePorts } from './engine_ports'
import type { PaneModel } from './reader_pane/pane_model'
import { newDialogGuard } from './draft_sending/dialog_guard'
import { createActions, newReaderState } from './draft_sending/reader_actions'
import { FRAME_MS, PANE_COLUMNS, createReaderPane, openPane, paneLines, redraw, showFallback } from './reader_pane/reader_pane'
import type { OverlayHandle } from './reader_pane/reader_pane'
import { applyReading, applyStatus, clearBand, clearOnPrompt, clearStatus, drawBand } from './reader_pane/reader_status'
import { PRIORITY_READ_TOOL, createPriorityReadTool, writeQuestionFile } from './stop_reading/priority_read_tool'
import type { PriorityReadParams } from './stop_reading/priority_read_tool'
import { createQuestionHold, registerOmpAsk } from './question_hold/question_hold'
import { questionTool } from './question_hold/question_tool'
import { reloadBranch } from './stop_reading/reload_branch'
import { createAnswerBook, saveReading } from './draft_sending/session_marks'
import { readSettings } from './reader_pane/reader_settings'
import { createStopReader, settingsReader } from './stop_reading/stop_reading'

// OMP ships as a Bun binary and Pi runs on Node. OMP keeps alt+p for its task-model picker and alt+shift+p for its plan-mode toggle (E6-host-differences.md), so it gets another key.
const IS_OMP = Boolean((process.versions as Record<string, string | undefined>).bun)
const FOCUS_KEY = IS_OMP ? 'alt+shift+r' : 'alt+p'
// OMP draws an overlay as a modal that takes every key (E6-host-differences.md), so its live state goes to this widget instead.
const WIDGET_KEY = 'priority-reader'
// The bottom border names the one move that applies now. The OMP modal always has the keys, and the OMP widget opens the card.
const HINT_WIDGET = `${FOCUS_KEY}: open card`
const paneHint = (focused: boolean) => (IS_OMP ? 'esc: close' : focused ? 'esc: back to editor' : 'alt+p or click: focus')

export default function priorityReader(pi: ExtensionAPI): void {
  // The reader is off in each new session.
  const reader = { ...newReaderState(), handle: null as OverlayHandle | null }
  let ctx: ExtensionContext | undefined
  // The session of the last session start. A question call from another session is a subagent call.
  let mainSession: string | undefined
  let frames: { cancel(): void } | undefined
  const ports = enginePorts(pi, () => ctx?.cwd ?? process.cwd())
  const remember = (c: ExtensionContext) => (ctx = c)
  const newest = () => reader.readings.at(-1)

  const model = (): PaneModel => ({
    on: reader.on,
    readings: reader.readings,
    marks: reader.marks,
    act: actForReading(reader.act, newest()?.n ?? 0),
    running: reader.running,
    stale: (reader.stale || reader.running) && reader.readings.length > 0,
    nextN: reader.readings.length + 1,
    frame: reader.frame,
    held: hold.held(),
  })

  const dialog = newDialogGuard()
  const actions = createActions({ pi, dialog, state: reader, ctx: () => ctx, refresh, unfocus, hide, closeAfterSend: IS_OMP, held: { pick: (i, label) => hold.pick(i, label), other: (i) => hold.other(i), send: () => hold.send(), decline: () => hold.decline() } })
  const pane = createReaderPane({ model, actions, columns: () => PANE_COLUMNS, hint: paneHint, dialog })
  const isOpen = () => reader.handle !== null && pane.state.visible

  // The OMP handle has close() only, and its modal is always focused, so esc closes it.
  function unfocus(): void {
    if (IS_OMP) return hide()
    pane.state.focused = false
    reader.handle?.unfocus?.()
  }

  function hide(): void {
    Object.assign(pane.state, { visible: false, focused: false })
    if (IS_OMP) reader.handle?.close?.()
    else reader.handle?.hide?.()
    reader.handle = null
    drawBandNow()
  }

  // The notify band holds the short line of the newest reading only while the pane is closed. OMP never shows that line.
  function drawBandNow(): void {
    const r = newest()
    if (r && ctx && reader.on) drawBand(ctx, r, { paneOpen: isOpen() || IS_OMP, notes: reader.notes })
  }

  // Opens the pane, or focuses the one that is open. False when the host gives no overlay.
  async function open(c: ExtensionContext, focus: boolean): Promise<boolean> {
    if (!isOpen()) reader.handle = await openPane(c, pane, focus)
    else if (focus) {
      reader.handle?.focus?.()
      pane.state.focused = true
    }
    drawBandNow()
    return reader.handle !== null
  }

  // OMP: the header and the card of the newest reading, drawn on the widget surface while the reader is on.
  function drawWidget(): void {
    if (!IS_OMP || !ctx) return
    const lines = reader.on ? paneLines(model(), { focusedRow: 0, scrollOffset: 0, focused: false, visible: true }, PANE_COLUMNS, HINT_WIDGET) : undefined
    ctx.ui.setWidget(WIDGET_KEY, lines, { placement: 'aboveEditor' })
  }

  // A closed pane is never redrawn, and the widget is drawn only while the reader is on (/priority-off clears it once).
  function refresh(): void {
    if (isOpen()) redraw(pane)
    if (reader.on) drawWidget()
  }

  // The queue does not await its sink. A reading that ends frees the indicator before anything else.
  async function onEvent(e: QueueEvent): Promise<void> {
    const c = ctx
    if (!c || e.kind === 'dropped') return
    if (e.kind === 'running') {
      reader.running = true
      frames?.cancel()
      frames = ports.clock.every(FRAME_MS, () => {
        reader.frame++
        refresh()
      })
      applyStatus(c, e, undefined, reader.readings.length + 1)
    } else {
      frames?.cancel()
      frames = undefined
      reader.running = false
      if (e.kind === 'saved' && e.reading) await onSaved(c, e.reading)
    }
    refresh()
  }

  async function onSaved(c: ExtensionContext, r: Reading): Promise<void> {
    reader.readings = ((await ports.store.get(readingsKey(r.sessionId))) as Reading[] | undefined) ?? []
    reader.stale = false
    saveReading(pi, r)
    answers.take(r)
    // A reading that finishes after /priority-off is saved, but the status line and the notify band stay empty.
    if (!reader.on) return
    reader.notes = true
    applyReading(c, r, isOpen() || IS_OMP)
  }

  const { settings, readStop } = settingsReader()
  const queue = createReaderQueue({ ports, settings, readStop, isOn: async () => reader.on, onEvent })
  const stops = createStopReader({ queue, switch: { isOn: () => reader.on }, seen: new Set() })
  const answers = createAnswerBook({ pi, state: reader })
  const hold = createQuestionHold({
    ports,
    queue,
    getSettings: () => readSettings(),
    isOn: () => reader.on,
    isMainLoop: (c) => c.sessionManager.getSessionId() === mainSession,
    openPane: async (focus) => (ctx && (await open(ctx, focus)) ? reader.handle : null),
    redraw: refresh,
    recordAnswers: answers.record,
    unfocus,
    dialog,
  })

  // Pi fires agent_settled for each turn end, and OMP fires session_stop. The handler returns nothing, so it never blocks a stop.
  // A turn that ends aborted makes no reading, so a card that a prompt made stale is current again.
  const onStop = (event: { aborted?: boolean; subagent?: boolean }, c: ExtensionContext) => {
    if (reader.on && event.aborted && reader.stale) {
      reader.stale = false
      refresh()
    }
    return stops.onStop(remember(c), event)
  }
  pi.on('agent_settled', onStop)
  pi.on('session_stop' as 'agent_settled', onStop)

  // A prompt makes the card stale and clears the status line and the notify lines. The handler never changes the prompt.
  pi.on('input', async (_event, c) => {
    remember(c)
    hold.drop()
    if (!reader.on) return
    reader.stale = true
    reader.notes = false
    const newestLine = newest()
    clearOnPrompt(c, newestLine && !(isOpen() || IS_OMP) ? newestLine : undefined)
    refresh()
  })

  // The readings and the marks follow the branch. Only a session start ends the stops that a reload cut off.
  const reload = (fresh: boolean) => async (_event: unknown, c: ExtensionContext) => {
    if (fresh) mainSession = c.sessionManager.getSessionId()
    await reloadBranch({ pi, ports, ctx: remember(c), state: reader, settings, fresh, onLost: (r) => applyReading(c, r, isOpen() || IS_OMP) })
    refresh()
  }
  pi.on('session_start', reload(true))
  if (IS_OMP) {
    pi.on('session_branch' as 'session_start', reload(false))
    pi.on('session_tree' as 'session_start', reload(false))
  }

  pi.registerCommand('priority-on', {
    description: 'Read each stop of this session and show the reading in a pane',
    handler: async (_args, c) => {
      reader.on = true
      remember(c)
      drawWidget()
      if (!IS_OMP) await open(c, false)
    },
  })
  pi.registerCommand('priority-off', {
    description: 'Stop reading and close the pane',
    handler: async (_args, c) => {
      remember(c)
      reader.on = false
      hide()
      clearStatus(c)
      clearBand(c)
      drawWidget()
    },
  })
  pi.registerCommand('priority-pane', {
    description: 'Open the reader pane, or focus it',
    handler: async (_args, c) => {
      // OMP draws the card as a modal that always has the keys, so it opens focused there. Pi leaves the focus in the editor.
      if (!(await open(remember(c), IS_OMP))) await showFallback(c, model(), { model, actions })
    },
  })
  // The tool reads through the process port and nothing else: no queue, no store, no pane. It works with the reader off.
  const readTool = (c?: ExtensionContext) =>
    createPriorityReadTool({ ports, getSettings: () => readSettings(), sessionFile: () => c?.sessionManager.getSessionFile(), writeQuestionFile })
  const described = readTool()
  pi.registerTool({
    name: PRIORITY_READ_TOOL,
    label: 'Priority read',
    description: described.description,
    parameters: described.parameters,
    // OMP mounts a 'discoverable' tool as a bash command when tools.commands is on. The call then lands in a bash or eval
    // record, and the next brief keeps it. 'essential' keeps the tool top-level, so the transcript adapter drops the call. Pi ignores the field.
    loadMode: 'essential',
    execute: (id: string, params: PriorityReadParams, signal: AbortSignal | undefined, _update: unknown, c: ExtensionContext) => readTool(c).execute(id, params, signal),
  } as Parameters<ExtensionAPI['registerTool']>[0])
  pi.registerTool(questionTool(hold) as Parameters<ExtensionAPI['registerTool']>[0])
  if (IS_OMP) registerOmpAsk(pi, hold, { isOn: () => reader.on, isMainLoop: (c) => c.sessionManager.getSessionId() === mainSession })
  pi.registerShortcut(FOCUS_KEY, {
    description: 'Focus the priority reader pane',
    handler: async (c) => {
      await open(remember(c), true)
    },
  })
}
