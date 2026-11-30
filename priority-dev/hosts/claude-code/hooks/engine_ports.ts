// The engine side of the core's ports: the one place where the process, the store, and the clock of the engine meet the core.
// The core reader never sees `$`. It gets these three ports, so a card and a reading behave the same in every host.
import type { Ports } from '../core/host_ports'

// The running indicator is cosmetic. A clock the engine refuses leaves the reading as it is.
function every($: any, ms: number, fn: () => void): { cancel(): void } {
  try {
    return $.clock.every(ms, fn)
  } catch {
    return { cancel: () => undefined }
  }
}

export function enginePorts($: any): Ports {
  return {
    process: { run: (argv, init) => $.process.run(argv, init) },
    store: {
      get: (key) => $.store.get(key),
      set: (key, value) => $.store.set(key, value),
      delete: (key) => $.store.delete(key),
      keys: () => $.store.keys(),
    },
    clock: { now: () => Date.now(), every: (ms, fn) => every($, ms, fn) },
  }
}
