// The reader queue: one live reading at a time, from a stop to a stored reading. It keeps only the newest waiting stop.
// The queue reaches the world through the three ports, the switch, and the event sink. The host supplies the ReadStop.
import type { Question, Reading } from '../cards_generation/reading'
import type { Ports, StorePort } from '../host_ports'
import { clearPending, markPending } from './pending_record'
import type { ReaderSettings } from './priority_process'

// A held AskUserQuestion call: its questions file is the --open-question input of the reading.
export type QuestionJob = { toolUseId: string; questions: Question[]; file: string }

export type StopJob = { sessionId: string; transcript: string; repo: string; at: string; lastMessage: string; question?: QuestionJob }

export type ReadStop = (job: StopJob, ports: Ports, settings: ReaderSettings) => Promise<Omit<Reading, 'n'>>

// `saved` holds the stored reading, a failed one too. `skipped` and `dropped` hold none.
export type QueueEvent = { kind: 'running' | 'saved' | 'dropped' | 'skipped'; sessionId: string; reading?: Reading }

export type ReaderQueue = { enqueue(job: StopJob): Promise<void>; isBusy(): boolean; isQuestionBusy(): boolean }

export const readingsKey = (sessionId: string) => `readings:${sessionId}`

// Stores the reading with the next number of its session, then clears its pending record.
// The record is cleared only once the reading is stored: a failed write leaves the stop pending for the next start.
export async function saveReading(store: StorePort, reading: Omit<Reading, 'n'>): Promise<Reading> {
  const key = readingsKey(reading.sessionId)
  const list = ((await store.get(key)) as Reading[] | undefined) ?? []
  const saved: Reading = { ...reading, n: list.length + 1 }
  await store.set(key, [...list, saved])
  await clearPending(store, reading.sessionId, reading.at)
  return saved
}

type Deps = { ports: Ports; settings: ReaderSettings; readStop: ReadStop; isOn(): Promise<boolean>; onEvent(e: QueueEvent): void }

export function createReaderQueue(d: Deps): ReaderQueue {
  let busy = false
  // True while the reading that runs is the one of a held question.
  let onQuestion = false
  let waiting: StopJob | null = null

  // The sink gets the event and is not awaited: the drain may then end in the same turn as its last event,
  // so a host that redraws on that event sees the queue idle. A sink that fails never stops the queue.
  const emit = (e: QueueEvent) => {
    try {
      void Promise.resolve(d.onEvent(e)).catch(() => undefined)
    } catch {
      // A sink that throws at once is treated like one that rejects.
    }
  }

  async function drain(): Promise<void> {
    busy = true
    try {
      while (waiting) {
        const job = waiting
        waiting = null
        onQuestion = Boolean(job.question)
        if (!(await d.isOn())) {
          // The person switched the reader off, so the skipped stop is not lost.
          await clearPending(d.ports.store, job.sessionId, job.at)
          emit({ kind: 'skipped', sessionId: job.sessionId })
          continue
        }
        emit({ kind: 'running', sessionId: job.sessionId })
        const reading = await saveReading(d.ports.store, await d.readStop(job, d.ports, d.settings))
        emit({ kind: 'saved', sessionId: job.sessionId, reading })
      }
    } finally {
      busy = false
      onQuestion = false
    }
  }

  return {
    async enqueue(job) {
      // The record must exist before the job can run or wait, so a reload cannot lose the job in silence.
      await markPending(d.ports.store, job)
      // A newer stop replaces a waiting one. The replaced stop gets no reading, so it is no longer pending.
      // The swap comes before the await, so a drain in that await takes the new job, not the replaced one.
      const replaced = waiting
      waiting = job
      if (replaced) {
        await clearPending(d.ports.store, replaced.sessionId, replaced.at)
        emit({ kind: 'dropped', sessionId: replaced.sessionId })
      }
      // A reading may outlive its session or a module reload. Its port calls then reject, and the reading is lost.
      if (!busy) drain().catch(() => undefined)
    },
    isBusy: () => busy,
    isQuestionBusy: () => busy && onQuestion,
  }
}
