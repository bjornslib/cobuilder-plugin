// The entry of the Pi package, for Pi (`pi install`) and for OMP (`omp plugin link`). It wires the three commands, the focus shortcut,
// the stop events, the core queue, and the pane. The card text comes from the core, and the drawing is in reader_pane.ts.
import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { EMPTY_ACT } from './core/cards_generation/act_state'
import type { Reading } from './core/cards_generation/reading'
import { createReaderQueue, readingsKey } from './core/queue_reader/reader_queue'
import type { QueueEvent } from './core/queue_reader/reader_queue'
import { enginePorts } from './engine_ports'
import { FRAME_MS, PANE_COLUMNS, createReaderPane, openPane, redraw, showFallback } from './reader_pane'
import type { OverlayHandle, PaneModel } from './reader_pane'
import { applyReading, applyStatus } from './reader_status'
import { saveReading } from './session_marks'
import { createStopReader, settingsReader } from './stop_reading'

// OMP ships as a Bun binary and Pi runs on Node. OMP keeps alt+p for its task-model picker (probe-record.md), so it gets another key.
const FOCUS_KEY = (process.versions as Record<string, string | undefined>).bun ? 'alt+shift+p' : 'alt+p'

export default function priorityReader(pi: ExtensionAPI): void {
  // The reader is off in each new session.
  const reader = { on: false, running: false, frame: 0, readings: [] as Reading[], handle: null as OverlayHandle | null }
  let ctx: ExtensionContext | undefined
  let frames: { cancel(): void } | undefined
  const ports = enginePorts(pi, () => ctx?.cwd ?? process.cwd())
  const remember = (c: ExtensionContext) => (ctx = c)

  const model = (): PaneModel => ({
    on: reader.on,
    readings: reader.readings,
    marks: {},
    act: { ...EMPTY_ACT, n: reader.readings.at(-1)?.n ?? 0 },
    running: reader.running,
    stale: reader.running && reader.readings.length > 0,
    nextN: reader.readings.length + 1,
    frame: reader.frame,
  })

  const pane = createReaderPane({ model, actions: { unfocus, hide }, columns: () => PANE_COLUMNS })
  const isOpen = () => reader.handle !== null && pane.state.visible

  function unfocus(): void {
    reader.handle?.unfocus()
    pane.state.focused = false
  }

  function hide(): void {
    reader.handle?.hide()
    reader.handle = null
    Object.assign(pane.state, { visible: false, focused: false })
  }

  // Opens the pane, or focuses the one that is open. False when the host gives no overlay.
  async function open(c: ExtensionContext, focus: boolean): Promise<boolean> {
    if (!isOpen()) reader.handle = await openPane(c, pane, focus)
    else if (focus) {
      reader.handle?.focus?.()
      pane.state.focused = true
    }
    return reader.handle !== null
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
        redraw(pane)
      })
      applyStatus(c, e, undefined, reader.readings.length + 1)
    } else {
      frames?.cancel()
      frames = undefined
      reader.running = false
      if (e.kind === 'saved' && e.reading) {
        reader.readings = ((await ports.store.get(readingsKey(e.sessionId))) as Reading[] | undefined) ?? []
        saveReading(pi, e.reading)
        applyReading(c, e.reading, isOpen())
      }
    }
    redraw(pane)
  }

  const { settings, readStop } = settingsReader()
  const queue = createReaderQueue({ ports, settings, readStop, isOn: async () => reader.on, onEvent })
  const stops = createStopReader({ queue, switch: { isOn: () => reader.on }, seen: new Set() })

  // Pi fires agent_settled for each turn end, and OMP fires session_stop. The handler returns nothing, so it never blocks a stop.
  const onStop = (event: { aborted?: boolean; subagent?: boolean }, c: ExtensionContext) => stops.onStop(remember(c), event)
  pi.on('agent_settled', onStop)
  pi.on('session_stop' as 'agent_settled', onStop)

  pi.registerCommand('priority-on', {
    description: 'Read each stop of this session and show the reading in a pane',
    handler: async (_args, c) => {
      reader.on = true
      await open(remember(c), true)
    },
  })
  pi.registerCommand('priority-off', {
    description: 'Stop reading and close the pane',
    handler: async (_args, c) => {
      remember(c)
      reader.on = false
      hide()
    },
  })
  pi.registerCommand('priority-pane', {
    description: 'Open the reader pane, or focus it',
    handler: async (_args, c) => {
      if (!(await open(remember(c), true))) await showFallback(c, model())
    },
  })
  pi.registerShortcut(FOCUS_KEY, {
    description: 'Focus the priority reader pane',
    handler: async (c) => {
      await open(remember(c), true)
    },
  })
}
