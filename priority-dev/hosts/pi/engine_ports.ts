// The engine side of the core's ports: the one place where the process, the store, and the clock of Pi meet the core.
// Only this file calls pi.exec. The core never sees the host.
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent'
import type { Ports } from './core/host_ports'

// pi.exec takes no environment, so a key goes in front of the command through `env`.
function commandOf(argv: string[], env: Record<string, string> | undefined): string[] {
  const keys = Object.entries(env ?? {}).map(([name, value]) => `${name}=${value}`)
  return keys.length ? ['env', ...keys, ...argv] : argv
}

export function enginePorts(pi: ExtensionAPI, cwd: () => string): Ports {
  // Pi appends entries and never changes one, so the store lives here. session_marks.ts mirrors what must outlive the process.
  const values = new Map<string, unknown>()
  return {
    process: {
      async run(argv, init) {
        const [command, ...args] = commandOf(argv, init.env)
        const done = await pi.exec(command as string, args, { cwd: init.cwd || cwd(), timeout: init.timeoutMs })
        const stopped = done.killed ? `The command was stopped after ${init.timeoutMs / 1000} seconds.` : ''
        return { exitCode: done.code, stdout: done.stdout, stderr: [done.stderr.trim(), stopped].filter(Boolean).join('\n') }
      },
    },
    store: {
      get: async (key) => values.get(key),
      set: async (key, value) => void values.set(key, value),
      delete: async (key) => void values.delete(key),
      keys: async () => [...values.keys()],
    },
    clock: {
      now: () => Date.now(),
      every(ms, fn) {
        const timer = setInterval(fn, ms)
        return { cancel: () => clearInterval(timer) }
      },
    },
  }
}
