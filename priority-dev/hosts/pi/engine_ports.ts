// The engine side of the core's ports: the one place where the process, the store, and the clock of Pi meet the core.
// Only this file calls pi.exec. The core never sees the host.
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent'
import type { Ports } from './core/host_ports'
import { savePending } from './draft_sending/session_marks'

// The ports, and `seed`, which loads values from the session file into the store without writing an entry.
export type EnginePorts = Ports & { seed(values: Record<string, unknown>): void }

// pi.exec takes no environment, so a key goes in front of the command through `env`.
function commandOf(argv: string[], env: Record<string, string> | undefined): string[] {
  const keys = Object.entries(env ?? {}).map(([name, value]) => `${name}=${value}`)
  return keys.length ? ['env', ...keys, ...argv] : argv
}

// The pending record of a stop must outlive a reload of the host, so it also goes into the session file.
const isPending = (key: string) => key.startsWith('pending:')

export function enginePorts(pi: ExtensionAPI, cwd: () => string): EnginePorts {
  // Pi appends entries and never changes one, so the store lives here. Only the pending records are mirrored into entries.
  const values = new Map<string, unknown>()
  return {
    process: {
      async run(argv, init) {
        const [command, ...args] = commandOf(argv, init.env)
        const done = await pi.exec(command as string, args, { cwd: init.cwd || cwd(), timeout: init.timeoutMs })
        const stopped = done.killed && init.timeoutMs !== undefined ? `The command was stopped after ${init.timeoutMs / 1000} seconds.` : ''
        return { exitCode: done.code, stdout: done.stdout, stderr: [done.stderr.trim(), stopped].filter(Boolean).join('\n') }
      },
    },
    store: {
      get: async (key) => values.get(key),
      async set(key, value) {
        values.set(key, value)
        if (isPending(key)) savePending(pi, key, value)
      },
      async delete(key) {
        values.delete(key)
        if (isPending(key)) savePending(pi, key, undefined, true)
      },
      keys: async () => [...values.keys()],
    },
    clock: {
      now: () => Date.now(),
      every(ms, fn) {
        const timer = setInterval(fn, ms)
        return { cancel: () => clearInterval(timer) }
      },
    },
    seed: (loaded) => Object.entries(loaded).forEach(([key, value]) => values.set(key, value)),
  }
}
