// Rebuilds the readings and the marks of the pane from the branch that the person is on (epic-E6-design, "Reload").
// A session start also ends the stops that a reload cut off: each one becomes a failed reading (IxD 5.1).
import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { EMPTY_ACT } from '../core/cards_generation/act_state'
import type { Reading } from '../core/cards_generation/reading'
import { lostReadings } from '../core/queue_reader/pending_record'
import type { ReaderSettings } from '../core/queue_reader/priority_process'
import { readingsKey, saveReading as storeReading } from '../core/queue_reader/reader_queue'
import type { EnginePorts } from '../engine_ports'
import type { ReaderState } from '../draft_sending/reader_actions'
import { restore, restorePending, saveReading } from '../draft_sending/session_marks'

type Reload = {
  pi: ExtensionAPI
  ports: EnginePorts
  ctx: ExtensionContext
  state: ReaderState
  settings: ReaderSettings
  // True at a session start, when the module values of the old run are gone. A move on the tree keeps a reading that runs.
  fresh: boolean
  onLost(r: Reading): void
}

export async function reloadBranch(d: Reload): Promise<void> {
  const sessionId = d.ctx.sessionManager.getSessionId()
  const back = restore(d.ctx)
  Object.assign(d.state, { readings: back.readings, marks: back.marks, act: { ...EMPTY_ACT, summaryClosed: d.state.act.summaryClosed }, stale: false })
  // The queue numbers the next reading from the store, so the store holds the readings of this branch.
  await d.ports.store.set(readingsKey(sessionId), back.readings)
  if (!d.fresh) return
  d.ports.seed(restorePending(d.ctx))
  for (const lost of await lostReadings(d.ports.store, d.settings, d.state.on, sessionId)) {
    const saved = await storeReading(d.ports.store, lost)
    saveReading(d.pi, saved)
    d.state.readings = [...d.state.readings, saved]
    d.onLost(saved)
  }
}
