// Slice 12: reader_settings.ts reads ~/.config/cobuilder-priority/settings.json (contracts.md, "Install contract (Pi package)").
// An empty priority_dev_dir or program gives ok:false with the message of IxD 3.1 "Settings missing", which names the settings file.
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { HOME, SETTINGS, load, writeSettings } from '../test_support/fake_pi'

type Result = { ok: true; settings: Record<string, any> } | { ok: false; error: string }

async function readSettings(file?: string): Promise<Result> {
  const mod = await load('reader_pane/reader_settings.ts')
  expect(typeof mod.readSettings, 'reader_settings.ts exports readSettings').toBe('function')
  return mod.readSettings(file) as Promise<Result>
}

const fileWith = (text: string) => {
  const file = join(mkdtempSync(join(tmpdir(), 'priority-pi-settings-')), 'settings.json')
  writeFileSync(file, text)
  return file
}

test('a complete settings file gives ok with its values, the key too', async () => {
  const result = await readSettings(fileWith(JSON.stringify({ ...SETTINGS, llm_api_key: 'sk-test' })))
  expect(result.ok).toBe(true)
  if (result.ok) expect(result.settings).toMatchObject({ priority_dev_dir: SETTINGS.priority_dev_dir, program: SETTINGS.program, timeout_seconds: SETTINGS.timeout_seconds, llm_api_key: 'sk-test' })
})

test('with no file argument it reads settings.json under ~/.config/cobuilder-priority', async () => {
  writeSettings(SETTINGS)
  const result = await readSettings()
  expect(result.ok, `read from ${HOME}/.config/cobuilder-priority/settings.json`).toBe(true)
})

test.each([
  ['an empty priority_dev_dir', { ...SETTINGS, priority_dev_dir: '' }],
  ['an empty program', { ...SETTINGS, program: '' }],
  ['no program key', { priority_dev_dir: SETTINGS.priority_dev_dir, timeout_seconds: 60 }],
  ['a blank program', { ...SETTINGS, program: '   ' }],
])('%s gives ok false, and the message names the settings file and the missing fields', async (_name, value) => {
  const result = await readSettings(fileWith(JSON.stringify(value)))
  expect(result.ok).toBe(false)
  if (!result.ok) {
    expect(result.error).toContain('settings.json')
    expect(result.error).toContain('priority_dev_dir')
    expect(result.error).toContain('program')
  }
})

test('a missing file and a file that is not JSON each give ok false and name the settings file', async () => {
  for (const file of [join(tmpdir(), 'priority-pi-no-such-dir', 'settings.json'), fileWith('{ not json')]) {
    const result = await readSettings(file)
    expect(result.ok, file).toBe(false)
    if (!result.ok) expect(result.error).toContain('settings.json')
  }
})
