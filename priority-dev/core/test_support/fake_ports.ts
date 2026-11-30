// RED support for the queue_reader tests: fake ports, a controllable readStop, and a wait helper.
// Nothing here calls the real clock, process, or store of an engine. The core is tested through these fakes only.
import assert from 'node:assert/strict'

export type Call = { argv: string[]; o: { cwd: string; env?: Record<string, string>; timeoutMs: number } }
export type Answer = { exitCode: number; stdout: string; stderr?: string } | Error

export const SETTINGS = { priority_dev_dir: '/work/priority-dev', program: 'probes/programs/d1.json', timeout_seconds: 120 }

// A process port that answers from `answers` in order. The last answer repeats. An Error answer rejects the call.
export function fakeProcess(answers: Answer[]) {
  const calls: Call[] = []
  const port = {
    async run(argv: string[], o: Call['o']) {
      calls.push({ argv: [...argv], o: { ...o } })
      const answer = answers[Math.min(calls.length - 1, answers.length - 1)] as Answer
      if (answer instanceof Error) throw answer
      return { exitCode: answer.exitCode, stdout: answer.stdout, stderr: answer.stderr ?? '' }
    },
  }
  return { port, calls }
}

export const ok = (value: unknown): Answer => ({ exitCode: 0, stdout: JSON.stringify(value) })

type StoreOptions = { rejectSet?: (key: string) => boolean; rejectDelete?: (key: string) => boolean; keysFail?: boolean }

// A store port over a Map. `ops` lists each write in order, as `set:<key>` and `delete:<key>`.
export function memoryStore(options: StoreOptions = {}) {
  const data = new Map<string, unknown>()
  const ops: string[] = []
  const port = {
    async get(key: string) {
      return data.get(key)
    },
    async set(key: string, value: unknown) {
      if (options.rejectSet?.(key)) throw new Error(`store refused set ${key}`)
      ops.push(`set:${key}`)
      data.set(key, value)
    },
    async delete(key: string) {
      if (options.rejectDelete?.(key)) throw new Error(`store refused delete ${key}`)
      ops.push(`delete:${key}`)
      data.delete(key)
    },
    async keys() {
      if (options.keysFail) throw new Error('store has no key list')
      return [...data.keys()]
    },
  }
  return { data, ops, port }
}

export const pendingKeys = (data: Map<string, unknown>) => [...data.keys()].filter((key) => key.startsWith('pending:'))

export function fakeClock() {
  const timers: number[] = []
  return {
    timers,
    port: {
      now: () => 1_000,
      every(ms: number, _fn: () => void) {
        timers.push(ms)
        return { cancel: () => undefined }
      },
    },
  }
}

export type FakePorts = { process: ReturnType<typeof fakeProcess>['port']; store: ReturnType<typeof memoryStore>['port']; clock: ReturnType<typeof fakeClock>['port'] }

export function fakePorts(store = memoryStore(), process = fakeProcess([ok({})])) {
  const clock = fakeClock()
  const ports: FakePorts = { process: process.port, store: store.port, clock: clock.port }
  return { ports, store, process, clock }
}

export const AT = (n: number) => `2026-11-30T10:0${n}:00.000Z`

export const job = (over: Record<string, unknown> = {}) => ({ sessionId: 'S1', transcript: '/home/me/.claude/projects/x/S1.jsonl', repo: '/work/app', at: AT(1), lastMessage: 'Done.', ...over })

const result = { status: 'waiting_answer', needs_human: true, priority: 'can_wait', steps: [], abstain: null }

export const doneReading = (j: { sessionId: string; at: string; repo: string }) => ({ sessionId: j.sessionId, at: j.at, repo: j.repo, program: SETTINGS.program, brief: 'digest-current', state: 'done', result, ms: 5 })

export const failedReading = (j: { sessionId: string; at: string; repo: string }, error = 'boom') => ({ sessionId: j.sessionId, at: j.at, repo: j.repo, program: SETTINGS.program, brief: 'digest-current', state: 'failed', error, ms: 5 })

type JobLike = { sessionId: string; at: string; repo: string }

// A readStop that waits for the test to release it. `log` holds `start:<at>` and `end:<at>` in order.
// `read` is what each call returns, so a test can give a failed reading. `seen` holds what each call got.
export function gatedReadStop(read: (j: JobLike) => object = doneReading) {
  const log: string[] = []
  const seen: { job: JobLike; ports: FakePorts; settings: unknown; keys: string[] }[] = []
  const gates: (() => void)[] = []
  const readStop = async (j: JobLike, ports: FakePorts, settings: unknown) => {
    log.push(`start:${j.at}`)
    seen.push({ job: j, ports, settings, keys: await ports.store.keys() })
    const gate = Promise.withResolvers<void>()
    gates.push(gate.resolve)
    await gate.promise
    log.push(`end:${j.at}`)
    return read(j)
  }
  return { readStop, log, seen, release: (i: number) => gates[i]?.() }
}

function after(ms: number): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>()
  setTimeout(resolve, ms)
  return promise
}

// Gives the queue's unawaited work time to run: each round is one macrotask, so every pending promise settles.
export async function until(check: () => boolean, what: string, rounds = 100) {
  for (let i = 0; i < rounds && !check(); i++) await after(0)
  assert.ok(check(), `waited for: ${what}`)
}

export const settle = () => after(5)
