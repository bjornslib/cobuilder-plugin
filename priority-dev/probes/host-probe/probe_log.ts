import { appendFileSync, mkdirSync } from 'node:fs'
import os from 'node:os'
import { join } from 'node:path'

export type ProbeKind = 'stop' | 'pane' | 'key' | 'question' | 'session'

export type ProbeLine = {
  at: string
  host: 'pi' | 'omp'
  kind: ProbeKind
  event: string
  turn?: number
  sessionId?: string
  leafId?: string
  detail?: Record<string, unknown>
}

export function logLine(line: Omit<ProbeLine, 'at' | 'host'>): void {
  try {
    const directory = process.env.HOST_PROBE_DIR || join(os.tmpdir(), 'host-probe')
    const entry: ProbeLine = { at: new Date().toISOString(), host: 'pi', ...line }
    mkdirSync(directory, { recursive: true })
    appendFileSync(join(directory, 'probe.jsonl'), `${JSON.stringify(entry)}\n`, 'utf8')
  } catch {
    // Logging must never interrupt the host.
  }
}
