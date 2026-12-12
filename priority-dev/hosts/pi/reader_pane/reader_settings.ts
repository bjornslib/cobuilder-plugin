// The reader settings of the Pi package: ~/.config/cobuilder-priority/settings.json (contracts.md, "Install contract (Pi package)").
// The names are the ones of the Claude Code plugin's userConfig. A missing or empty field gives the "Settings missing" text of IxD 3.1.
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { ReaderSettings } from '../core/queue_reader/priority_process'

export type SettingsResult = { ok: true; settings: ReaderSettings } | { ok: false; error: string }

const SHOWN_PATH = '~/.config/cobuilder-priority/settings.json'
const DEFAULT_TIMEOUT_SECONDS = 180

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

// The file is read at each call, so an edit takes effect at the next stop.
export async function readSettings(file: string = join(homedir(), '.config', 'cobuilder-priority', 'settings.json')): Promise<SettingsResult> {
  const missing: SettingsResult = { ok: false, error: `Set priority_dev_dir and program in ${SHOWN_PATH}.` }
  let raw: string
  try {
    raw = await readFile(file, 'utf8')
  } catch {
    return missing
  }
  let found: Record<string, unknown>
  try {
    found = JSON.parse(raw) as Record<string, unknown>
  } catch {
    return { ok: false, error: `${SHOWN_PATH} is not valid JSON. It must set priority_dev_dir and program.` }
  }
  const priority_dev_dir = text(found.priority_dev_dir)
  const program = text(found.program)
  if (!priority_dev_dir || !program) return missing
  const timeout_seconds = Number(found.timeout_seconds) || DEFAULT_TIMEOUT_SECONDS
  return { ok: true, settings: { priority_dev_dir, program, timeout_seconds, llm_api_key: text(found.llm_api_key) } }
}
