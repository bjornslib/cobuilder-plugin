// The stop handler of the Pi package: a turn end gives one job for the core queue, once per session and leaf, and only while the reader is on.
// It also holds the ReadStop that reads the settings file at each stop.
import type { ExtensionContext } from '@earendil-works/pi-coding-agent'
import { readWithOneCommand } from '../core/queue_reader/reader_queue'
import type { ReadStop, ReaderQueue } from '../core/queue_reader/reader_queue'
import type { ReaderSettings } from '../core/queue_reader/priority_process'
import { readSettings } from '../reader_pane/reader_settings'

export type ReaderSwitch = { isOn(): boolean }
export type StopReader = { onStop(ctx: ExtensionContext, event?: { aborted?: boolean; subagent?: boolean }): Promise<void> }

// The text of the newest assistant message on the branch, for the answer labels of the card.
type BranchEntry = { type?: string; message?: { role?: string; content?: unknown } }

function lastAssistantText(branch: readonly BranchEntry[]): string {
  for (const entry of [...branch].reverse()) {
    if (entry.type !== 'message' || entry.message?.role !== 'assistant') continue
    const content = entry.message.content
    if (typeof content === 'string') return content
    const parts = Array.isArray(content) ? (content as { type?: string; text?: string }[]) : []
    return parts.filter((part) => part.type === 'text').map((part) => String(part.text)).join('\n')
  }
  return ''
}

// The switch off, an aborted turn, and a subagent stop return before the dedupe key, the queue, and the store.
// Pi fires agent_settled and OMP fires session_stop for one turn, and a host may fire one event twice: the key drops the repeat.
// The pending record of a stop is keyed by session and `at`, so `at` rises by at least one millisecond for each stop:
// two stops in the same millisecond must not share a record.
export function createStopReader(d: { queue: ReaderQueue; switch: ReaderSwitch; seen: Set<string> }): StopReader {
  let last = 0
  return {
    async onStop(ctx, event) {
      if (!d.switch.isOn() || event?.aborted || event?.subagent) return
      const session = ctx.sessionManager
      const transcript = session.getSessionFile()
      if (!transcript) return
      const sessionId = session.getSessionId()
      const leafId = session.getLeafId() ?? ''
      const key = `${sessionId}:${leafId}`
      if (d.seen.has(key)) return
      d.seen.add(key)
      last = Math.max(Date.now(), last + 1)
      await d.queue.enqueue({ sessionId, leafId, transcript, repo: ctx.cwd, at: new Date(last).toISOString(), lastMessage: lastAssistantText(session.getBranch()) })
    },
  }
}

// A ReadStop that reads settings.json at each stop. A missing field gives a failed reading with no process call.
// `settings` holds the values of the newest stop, for the queue to hand on.
export function settingsReader(): { settings: ReaderSettings; readStop: ReadStop } {
  const settings: ReaderSettings = { priority_dev_dir: '', timeout_seconds: 0 }
  const readStop: ReadStop = async (job, ports) => {
    const found = await readSettings()
    if (!found.ok) return { sessionId: job.sessionId, at: job.at, repo: job.repo, program: '', brief: 'no-digest', state: 'failed', error: found.error, ms: 0 }
    Object.assign(settings, found.settings)
    return readWithOneCommand(job, ports, settings)
  }
  return { settings, readStop }
}
