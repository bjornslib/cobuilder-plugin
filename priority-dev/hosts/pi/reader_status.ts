// The status line and the summary line of the reader (IxD 3.2, 6.3). The words come from the core, never from this file's own table.
import type { ExtensionContext } from '@earendil-works/pi-coding-agent'
import { bandLine } from './core/cards_generation/card_view'
import type { Reading } from './core/cards_generation/reading'
import type { QueueEvent } from './core/queue_reader/reader_queue'

const STATUS_KEY = 'priority-reader'
const BAND_KEY = 'priority-notify'

// `nextN` is the number of the reading that runs. A reading that is saved names itself.
export function statusText(event: QueueEvent, r: Reading | undefined, nextN?: number): string | undefined {
  if (event.kind === 'running') return `Priority reader · ${nextN ? `#${nextN} ` : ''}running…`
  if (event.kind !== 'saved' || !r) return undefined
  if (r.state === 'failed') return `Priority reader · #${r.n} failed`
  return `Priority reader · #${r.n} ready${r.result?.needs_human ? ' · needs you' : ''}`
}

export function applyStatus(ctx: ExtensionContext, event: QueueEvent, r: Reading | undefined, nextN?: number): void {
  ctx.ui.setStatus(STATUS_KEY, statusText(event, r, nextN))
}

export function clearStatus(ctx: ExtensionContext): void {
  ctx.ui.setStatus(STATUS_KEY, undefined)
}

// The summary line of the newest reading, above the editor. It shows while the pane is closed.
export function showSummary(ctx: ExtensionContext, r: Reading): void {
  ctx.ui.setWidget(BAND_KEY, [bandLine(r)], { placement: 'aboveEditor' })
}

export function applyReading(ctx: ExtensionContext, r: Reading, paneOpen: boolean): void {
  applyStatus(ctx, { kind: 'saved', sessionId: r.sessionId, reading: r }, r)
  if (!paneOpen) showSummary(ctx, r)
}
