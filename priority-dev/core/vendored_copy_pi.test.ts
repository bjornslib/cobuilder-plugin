// Slice 12 (epic-E5 Risk 1, epic-E6 Risk 10): hosts/pi/core is a committed real-file copy of priority-dev/core, written by `npm run sync-core`.
// vendored_copy.test.ts belongs to slice 10 and lists claude-code only. This file pins the copy of the Pi package, with the same rules.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const CORE = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '')
const ROOT = join(CORE, '..')
const COPY = join(ROOT, 'hosts', 'pi', 'core')

function tree(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === 'node_modules' || name === 'test_support' || /\.test\.tsx?$/.test(name)) return []
    const path = join(dir, name)
    return statSync(path).isDirectory() ? tree(path) : [path]
  })
}

test('tools/sync_core.mjs lists pi among its hosts, next to claude-code', () => {
  const script = readFileSync(join(ROOT, 'tools', 'sync_core.mjs'), 'utf8')
  const hosts = /const HOSTS\s*=\s*\[([^\]]*)\]/.exec(script)?.[1] ?? ''
  expect(hosts).toContain("'claude-code'")
  expect(hosts).toContain("'pi'")
})

test('hosts/pi/core is a real folder, not a link', () => {
  expect(existsSync(COPY), 'hosts/pi/core exists').toBe(true)
  expect(statSync(COPY).isDirectory()).toBe(true)
  expect(readdirSync(join(ROOT, 'hosts', 'pi'), { withFileTypes: true }).find((e) => e.name === 'core')?.isSymbolicLink(), 'it is no symlink').toBe(false)
})

test('hosts/pi/core holds the same files and the same bytes as priority-dev/core', () => {
  expect(existsSync(COPY), 'hosts/pi/core exists').toBe(true)
  const source = tree(CORE).map((p) => relative(CORE, p)).sort()
  const vendored = tree(COPY).map((p) => relative(COPY, p)).sort()
  expect(vendored, 'the file lists are the same').toEqual(source)
  const changed = source.filter((file) => !readFileSync(join(CORE, file)).equals(readFileSync(join(COPY, file))))
  expect(changed, 'files whose bytes differ').toEqual([])
})

test('the copy carries readWithOneCommand, the ReadStop that the Pi package uses', () => {
  const file = join(COPY, 'queue_reader', 'reader_queue.ts')
  expect(existsSync(file), 'hosts/pi/core/queue_reader/reader_queue.ts').toBe(true)
  expect(readFileSync(file, 'utf8')).toMatch(/export (async )?(function|const) readWithOneCommand\b/)
})
