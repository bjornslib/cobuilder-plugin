// The reader: one live reading at a time, from a main-loop Stop to a stored reading.
// The queue, the pending record, and the process runner come from the core. This file keeps the two-command ReadStop,
// the reader switch, and the pane side: the status line, the toast, the redraw tick, and the wait.
import { atom, read as readAtom, update } from 'claude-code'
import type { PluginOptions } from 'claude-code'
import type { Ports } from '../core/host_ports'
import { lostReadings } from '../core/queue_reader/pending_record'
import { runPriority } from '../core/queue_reader/priority_process'
import type { ReaderSettings } from '../core/queue_reader/priority_process'
import { createReaderQueue, readingsKey, saveReading } from '../core/queue_reader/reader_queue'
import type { QueueEvent, StopJob } from '../core/queue_reader/reader_queue'
import type { Digest, DigestAbstain, Reading, ReadingResult } from '../types'
import { takeAnswers } from './answers'
import { enginePorts } from './engine_ports'
import { answersOf } from './labels'

export { readingsKey }
export type { QuestionJob, StopJob } from '../core/queue_reader/reader_queue'

// The pane reads the same tick, so a write here redraws it.
const tick = atom({ plugin: 'cobuilder-priority', key: 'tick' } as const, 0)
// The reader switch. A stop that waits runs only while the switch is still on.
const switchedOn = atom({ plugin: 'cobuilder-priority', key: 'on' } as const, false)

export const PANE_ID = 'priority-reader'

const LOG_DIR = 'reports/logs/live'
// The running indicator moves once each 120 ms while a reading runs.
const FRAME_MS = 120

// What the queue needs from the engine, made at each enqueue. The engine handle `$` stays inside these closures.
// A reading may outlive the call that queued it, so the queue reads the newest set. A hot reload starts it over.
type Engine = { ports: Ports; settings: ReaderSettings; isOn(): Promise<boolean>; onEvent(e: QueueEvent): Promise<void> }
let engine: Engine | undefined
const newest = () => engine as Engine

function settingsOf(options: PluginOptions): ReaderSettings {
  return {
    priority_dev_dir: String(options.priority_dev_dir ?? ''),
    program: String(options.program ?? ''),
    timeout_seconds: Number(options.timeout_seconds ?? 180),
    llm_api_key: String(options.llm_api_key ?? ''),
  }
}

function engineOf($: any, options: PluginOptions): Engine {
  const ports = enginePorts($)
  return { ports, settings: settingsOf(options), isOn: async () => Boolean(await readAtom($, switchedOn)), onEvent: (e) => onEvent($, ports, e) }
}

const queue = createReaderQueue({
  ports: { get process() { return newest().ports.process }, get store() { return newest().ports.store }, get clock() { return newest().ports.clock } },
  settings: new Proxy({} as ReaderSettings, { get: (_target, key) => newest().settings[key as keyof ReaderSettings] }),
  readStop,
  isOn: () => newest().isOn(),
  onEvent: (e) => newest().onEvent(e),
})

// True from a prompt until the next reading is saved. The pane and the band wait for that reading.
let awaiting = false
let frames: { cancel(): void } | undefined

// True while a reading runs. The pane shows it as running….
export const isBusy = () => queue.isBusy()

// True while the running reading is the one of a held question. The pane header shows ready then.
export const isQuestionBusy = () => queue.isQuestionBusy()

// True while a reading runs or the reader waits for the next one. The previous turn dims then.
export const isQuiet = () => queue.isBusy() || awaiting

export const isWaiting = () => awaiting

// Called at a prompt.submit. The pane redraws, so the previous turn dims until the next reading.
export async function startWaiting($: any): Promise<void> {
  awaiting = true
  await update($, tick, (n) => n + 1)
}

// Ends the wait with no reading: a switch off, a stop the switch skips, or a turn that aborts.
export async function stopWaiting($: any): Promise<void> {
  awaiting = false
  await update($, tick, (n) => n + 1)
}

// Puts the stop in the queue. The queue starts a reading when none runs and keeps only the newest waiting stop.
export async function enqueue($: any, job: StopJob, options: PluginOptions): Promise<void> {
  engine = engineOf($, options)
  await queue.enqueue(job)
}

// The queue does not await its sink, so the sink ends each event in its own way: a failed redraw leaves the reading as it is.
async function onEvent($: any, ports: Ports, e: QueueEvent): Promise<void> {
  if (e.kind === 'running') {
    startFrames($, ports)
    await update($, tick, (n) => n + 1)
  } else if (e.kind === 'saved') {
    stopFrames()
    await afterSave($, e.reading as Reading)
  } else if (e.kind === 'skipped') {
    await stopWaiting($)
    // The queue is idle by now, so this redraw drops the running indicator.
    await update($, tick, (n) => n + 1)
  }
}

// The frame timer stops with the reading. A reading that ends with no event (a store that refuses it) stops it at the next frame.
function startFrames($: any, ports: Ports): void {
  stopFrames()
  frames = ports.clock.every(FRAME_MS, () => {
    if (!queue.isBusy()) stopFrames()
    void update($, tick, (n) => n + 1)
  })
}

function stopFrames(): void {
  frames?.cancel()
  frames = undefined
}

// What a stored reading does to the pane, the status line, and the toast.
async function afterSave($: any, reading: Reading): Promise<void> {
  if (reading.stop_kind === 'question') await takeAnswers($, reading)
  // At a stop the session waits for the next prompt. The status line says a reading is ready.
  const what = reading.state === 'failed' ? 'failed' : `ready${reading.result?.needs_human ? ' · needs you' : ''}`
  $.ui.status(`Priority reader · #${reading.n} ${what}`)
  if (asksPerson(reading)) $.ui.toast(`Priority reader · #${reading.n} needs you`)
  awaiting = false
  await scrollPaneToTop($)
  await update($, tick, (t) => t + 1)
}

function missingSettings(settings: ReaderSettings): string[] {
  return (['priority_dev_dir', 'program'] as const).filter((name) => !String(settings[name] ?? '').trim())
}

// The two-command read of a stop: priority digest, then priority interpret.
async function readStop(job: StopJob, ports: Ports, settings: ReaderSettings): Promise<Omit<Reading, 'n'>> {
  const started = ports.clock.now()
  const base = { sessionId: job.sessionId, at: job.at, repo: job.repo, program: String(settings.program ?? ''), ...answersOf(job.lastMessage), ...questionFields(job) }
  const failed = (error: string) => ({ ...base, brief: 'digest-current' as const, state: 'failed' as const, error, ms: ports.clock.now() - started })
  const missing = missingSettings(settings)
  if (missing.length) return failed(`Set ${missing.join(' and ')} in /config for cobuilder-priority.`)
  try {
    const digest = await runPriority(ports.process, settings, ['digest', job.transcript, '--log-dir', LOG_DIR])
    const brief = await briefShape(ports, job.sessionId, isAbstain(digest))
    const label = brief === 'digest-current' ? 'current' : 'previous'
    const args = ['interpret', job.transcript, '--log-dir', LOG_DIR, '--program', base.program, '--digest', label, ...openQuestionArgs(job)]
    const result = (await runPriority(ports.process, settings, args)) as ReadingResult
    const kept = isAbstain(digest) ? { digestAbstain: abstainOf(digest as DigestAbstain) } : { digest: digest as Digest }
    return { ...base, brief, state: 'done', result, ...kept, ms: ports.clock.now() - started }
  } catch (err) {
    return failed(String((err as Error)?.message ?? err))
  }
}

// The fields of a reading of a held question. A turn-end reading has none.
function questionFields(job: StopJob): Partial<Pick<Reading, 'stop_kind' | 'questions' | 'toolUseId'>> {
  return job.question ? { stop_kind: 'question', questions: job.question.questions, toolUseId: job.question.toolUseId } : {}
}

function openQuestionArgs(job: StopJob): string[] {
  return job.question ? ['--open-question', job.question.file] : []
}

// A digest abstain stores nothing: the brief then holds the digest of an earlier stop, or none.
async function briefShape({ store }: Ports, sessionId: string, abstained: boolean): Promise<Reading['brief']> {
  const key = `digested:${sessionId}`
  if (!abstained) {
    await store.set(key, true)
    return 'digest-current'
  }
  return (await store.get(key)) ? 'digest-previous' : 'no-digest'
}

// The reason always, and the detail when the CLI gave one.
function abstainOf({ reason, detail }: DigestAbstain): DigestAbstain {
  return detail === undefined ? { reason } : { reason, detail }
}

function isAbstain(digest: unknown): boolean {
  return typeof digest === 'object' && digest !== null && 'reason' in digest
}

// Called at a session.start. Each stop that a reload lost gets a failed reading, found by the core's pending record.
export async function failLostStops($: any, options: PluginOptions): Promise<void> {
  const on = await readAtom($, switchedOn)
  const { store } = enginePorts($)
  for (const lost of await lostReadings(store, settingsOf(options), on, await $.session.id())) await afterSave($, await saveReading(store, lost))
}

// Moves the pane body to its first row, so a new card opens at the top. The move is cosmetic:
// a move the engine refuses, or cannot answer, leaves the saved reading as it is.
export async function scrollPaneToTop($: any): Promise<void> {
  await $.ui.scroll({ to: 'start', in: PANE_ID }).catch(() => undefined)
}

// Only a done reading that needs the person raises the toast. A failed or abstained one does not.
function asksPerson(reading: Omit<Reading, 'n'>): boolean {
  return reading.state === 'done' && !reading.result?.abstain && reading.result?.needs_human === true
}
