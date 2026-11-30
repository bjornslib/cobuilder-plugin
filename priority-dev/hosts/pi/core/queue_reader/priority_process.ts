// The CLI runner: it starts the priority-dev CLI through the process port and parses its JSON output (ADR-0051).
import type { ProcessPort } from '../host_ports'

// What the reader needs from the host settings. A host passes the values it holds.
export type ReaderSettings = { priority_dev_dir: string; program?: string; timeout_seconds: number; llm_api_key?: string }

const MAX_SECONDS = 600
// The priority digest command tries the digest up to three times, so its limit is three timeouts.
const DIGEST_ATTEMPTS = 3

// Runs one priority command in the priority-dev folder and parses its JSON output.
export async function runPriority(port: ProcessPort, settings: ReaderSettings, args: string[]): Promise<unknown> {
  const seconds = Math.min(MAX_SECONDS, Number(settings.timeout_seconds ?? 180) || 180)
  const attempts = args[0] === 'digest' ? DIGEST_ATTEMPTS : 1
  const key = String(settings.llm_api_key ?? '').trim()
  const init = {
    cwd: String(settings.priority_dev_dir),
    timeoutMs: Math.min(MAX_SECONDS, seconds * attempts) * 1000,
    ...(key ? { env: { LLM_API_KEY: key } } : {}),
  }
  const run = await port.run(['uv', 'run', 'priority', ...args], init)
  if (run.exitCode !== 0) {
    const last = String(run.stderr || run.stdout).trim().split('\n').pop() ?? ''
    throw new Error(`priority ${args[0]} exited with ${run.exitCode}: ${last}`)
  }
  try {
    return JSON.parse(run.stdout)
  } catch {
    throw new Error(`priority ${args[0]} printed no JSON: ${String(run.stdout).slice(0, 200)}`)
  }
}
