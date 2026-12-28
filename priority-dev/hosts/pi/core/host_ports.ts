// The three ports through which the core reaches a host: a process, a store, and a clock.
// A host builds them from its engine, and the core never calls an engine itself.

export type ProcessPort = {
  // With no `timeoutMs` the program runs until it ends.
  run(argv: string[], o: { cwd: string; env?: Record<string, string>; timeoutMs?: number }): Promise<{ exitCode: number; stdout: string; stderr: string }>
}

export type StorePort = {
  get(key: string): Promise<unknown>
  set(key: string, value: unknown): Promise<void>
  delete(key: string): Promise<void>
  keys(): Promise<string[]>
}

export type ClockPort = { now(): number; every(ms: number, fn: () => void): { cancel(): void } }

export type Ports = { process: ProcessPort; store: StorePort; clock: ClockPort }
