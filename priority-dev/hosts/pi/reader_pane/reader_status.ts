// The status line, the notify band, and the toast of the reader (IxD 3.2, 6.3). The words come from the core, never from this file's own table.
import type { ExtensionContext } from '@earendil-works/pi-coding-agent'
import { bandLine } from '../core/cards_generation/card_view'
import type { Reading } from '../core/cards_generation/reading'
import type { QueueEvent } from '../core/queue_reader/reader_queue'

const STATUS_KEY = 'priority-reader'
const BAND_KEY = 'priority-notify'
// The notify band shows this many notify lines. The others are counted in one line.
const MAX_NOTIFY = 3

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

// One line for each notify step of the reading, and one line that counts the rest.
function notifyLines(r: Reading): string[] {
  const lines = (r.result?.steps ?? []).filter((s) => s.kind === 'notify').map((s) => `Notification: ${String(s.excerpt ?? '')}`)
  return lines.length > MAX_NOTIFY ? [...lines.slice(0, MAX_NOTIFY), `+${lines.length - MAX_NOTIFY} more in the pane`] : lines
}

// The notify band above the editor: the notify lines of the newest reading, then its short line while the pane is closed.
// The band is removed when it has no line.
export function drawBand(ctx: ExtensionContext, r: Reading, o: { paneOpen: boolean; notes: boolean }): void {
  const lines = [...(o.notes ? notifyLines(r) : []), ...(o.paneOpen ? [] : [bandLine(r)])]
  ctx.ui.setWidget(BAND_KEY, lines.length ? lines : undefined, { placement: 'aboveEditor' })
}

export function clearBand(ctx: ExtensionContext): void {
  ctx.ui.setWidget(BAND_KEY, undefined, { placement: 'aboveEditor' })
}

// A done reading that is not an abstain and needs the person raises one toast.
const needsToast = (r: Reading) => r.state === 'done' && !r.result?.abstain && Boolean(r.result?.needs_human)

export function applyReading(ctx: ExtensionContext, r: Reading, paneOpen: boolean): void {
  applyStatus(ctx, { kind: 'saved', sessionId: r.sessionId, reading: r }, r)
  drawBand(ctx, r, { paneOpen, notes: true })
  if (needsToast(r)) ctx.ui.notify(bandLine(r), 'warning')
}

// A prompt makes the card stale: the status line clears, and so do the notify lines.
// `lineOf` is the newest reading when the pane is closed, so its short line stays.
export function clearOnPrompt(ctx: ExtensionContext, lineOf?: Reading): void {
  clearStatus(ctx)
  if (lineOf) drawBand(ctx, lineOf, { paneOpen: false, notes: false })
  else clearBand(ctx)
}
