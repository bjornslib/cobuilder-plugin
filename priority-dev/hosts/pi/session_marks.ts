// What the Pi package keeps in the session file. Slice 12 stores each reading as one `priority.reading` entry.
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent'
import type { Reading } from './core/cards_generation/reading'

export function saveReading(pi: ExtensionAPI, reading: Reading): void {
  pi.appendEntry('priority.reading', reading)
}
