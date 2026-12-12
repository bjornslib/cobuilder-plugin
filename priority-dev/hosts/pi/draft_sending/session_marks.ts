// What the Pi package keeps in the session file, as custom entries that follow the branch (epic-E6-design, "Reload"):
// `priority.reading` for a stored reading, `priority.mark` for a mark, and `priority.pending` for a stop that waits for its reading.
// Pi appends entries and never changes one, so a later entry wins, and a pending record ends with a `deleted` entry.
import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { markAfter } from '../core/cards_generation/act_state'
import type { Mark, Reading } from '../core/cards_generation/reading'

const READING = 'priority.reading'
const MARK = 'priority.mark'
const PENDING = 'priority.pending'

export function saveReading(pi: ExtensionAPI, reading: Reading): void {
  pi.appendEntry(READING, reading)
}

export function saveMark(pi: ExtensionAPI, sessionId: string, n: number, mark: Mark): void {
  pi.appendEntry(MARK, { sessionId, n, mark })
}

// A key that is set gives its value. A key that is deleted gives `deleted`.
export function savePending(pi: ExtensionAPI, key: string, value: unknown, deleted = false): void {
  pi.appendEntry(PENDING, deleted ? { key, deleted } : { key, value })
}

type Entry = { type?: string; customType?: string; data?: unknown }

// The entries of one type on the branch that the person is on, in order. An entry of another branch is not in getBranch().
function branchEntries<T>(ctx: ExtensionContext, customType: string): T[] {
  return (ctx.sessionManager.getBranch() as Entry[]).filter((e) => e.type === 'custom' && e.customType === customType).map((e) => e.data as T)
}

export function restore(ctx: ExtensionContext): { readings: Reading[]; marks: Record<number, Mark> } {
  const marks: Record<number, Mark> = {}
  for (const entry of branchEntries<{ n: number; mark: Mark }>(ctx, MARK)) marks[entry.n] = entry.mark
  return { readings: branchEntries<Reading>(ctx, READING), marks }
}

// The pending records that no later entry deleted, by store key.
export function restorePending(ctx: ExtensionContext): Record<string, unknown> {
  const pending: Record<string, unknown> = {}
  for (const entry of branchEntries<{ key: string; value?: unknown; deleted?: boolean }>(ctx, PENDING)) {
    if (entry.deleted) delete pending[entry.key]
    else pending[entry.key] = entry.value
  }
  return pending
}

// The answers of a sent question go on the mark of the reading of that call. Send never waits for the reading,
// so answers that come first wait here, and the reading takes them when it lands.
export type Answered = { toolUseId: string; answers: Record<string, string> }

export function createAnswerBook(d: { pi: ExtensionAPI; state: { readings: Reading[]; marks: Record<number, Mark> } }) {
  let waiting: Answered | null = null

  function write(r: Reading, a: Answered): void {
    const mark = markAfter(d.state.marks[r.n], { answers: a.answers }, new Date().toISOString())
    d.state.marks = { ...d.state.marks, [r.n]: mark }
    saveMark(d.pi, r.sessionId, r.n, mark)
  }

  return {
    record(a: Answered): void {
      const r = d.state.readings.find((x) => x.toolUseId === a.toolUseId)
      if (r) write(r, a)
      else waiting = a
    },
    take(r: Reading): void {
      if (!waiting || waiting.toolUseId !== r.toolUseId) return
      write(r, waiting)
      waiting = null
    },
  }
}
