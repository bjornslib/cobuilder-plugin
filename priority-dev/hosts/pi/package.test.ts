// Slice 12: the structure that the Pi package must have: its manifest, its files, its imports, its workspace entry, and its boundary record.
// These checks read structure and references, not wording. The behavior is pinned by the other test files of this folder.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const PKG = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '')
const DEV = join(PKG, '..', '..')
const REPO = join(DEV, '..')
const CONTEXTS = join(REPO, 'docs', 'architecture', 'contexts')

const FILES = ['index.ts', 'engine_ports.ts', 'reader_pane/reader_settings.ts', 'stop_reading/stop_reading.ts', 'reader_pane/reader_pane.ts', 'reader_pane/reader_status.ts', 'draft_sending/session_marks.ts']

const text = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const importsOf = (path: string) => [...text(path).matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)].map((m) => m[1] as string)
// The source files of the package, as paths below the package folder: the root files and the files of each group. The vendored core and node_modules are not the package.
const sourcesIn = (dir: string): string[] =>
  readdirSync(join(PKG, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = dir ? `${dir}/${e.name}` : e.name
    if (e.isDirectory()) return e.name === 'core' || e.name === 'node_modules' || e.name === 'test_support' ? [] : sourcesIn(rel)
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [rel] : []
  })
const sources = () => sourcesIn('')
// Where an import of a source file lands, as a path below the package folder.
const landing = (n: string, target: string) => relative(PKG, join(PKG, dirname(n), target))

test('package.json holds one Pi extension entry, host peers at any version, and a test script', () => {
  const manifest = JSON.parse(text(join(PKG, 'package.json')) || '{}') as Record<string, any>
  expect(manifest.pi?.extensions, 'pi.extensions').toEqual(['./index.ts'])
  const peers = Object.entries(manifest.peerDependencies ?? {})
  expect(peers.length, 'at least one host peer').toBeGreaterThan(0)
  expect(peers.filter(([, range]) => range !== '*'), 'every peer range is *').toEqual([])
  expect(manifest.scripts?.test, 'a test script').toBeTruthy()
})

test('priority-dev/package.json lists hosts/pi as a workspace, so npm test --workspaces runs these tests', () => {
  const root = JSON.parse(text(join(DEV, 'package.json')) || '{}') as { workspaces?: string[] }
  expect(root.workspaces).toContain('hosts/pi')
})

test('the package holds its seven source files', () => {
  expect(FILES.filter((f) => !existsSync(join(PKG, f)))).toEqual([])
})

test('hosts/pi/core exists, and the package imports the core only through it', () => {
  expect(existsSync(join(PKG, 'core', 'queue_reader', 'reader_queue.ts')), 'hosts/pi/core holds the core').toBe(true)
  const outside = sources().flatMap((n) => importsOf(join(PKG, n)).filter((t) => landing(n, t).startsWith('..')).map((t) => `${n} imports ${t}`))
  expect(outside, 'no import leaves the package folder').toEqual([])
  const direct = sources().filter((n) => importsOf(join(PKG, n)).some((t) => /priority-dev\/src|src\/priority|\.\.\/\.\.\/core/.test(t)))
  expect(direct, 'no import of the Python package or of the source core').toEqual([])
})

test('every relative import of a package source file resolves to a file', () => {
  const missing: string[] = []
  for (const name of sources()) {
    for (const target of importsOf(join(PKG, name)).filter((t) => t.startsWith('.'))) {
      const base = join(PKG, dirname(name), target)
      if (!['.ts', '.tsx', '/index.ts'].some((ext) => existsSync(base + ext)) && !existsSync(base)) missing.push(`${name} imports ${target}`)
    }
  }
  expect(missing).toEqual([])
  expect(sources().length, 'there are source files to check').toBeGreaterThan(0)
})

test('only engine_ports.ts calls pi.exec, so the process, the store, and the clock reach the core through the three ports', () => {
  const callers = sources().filter((n) => /\bpi\.exec\s*\(/.test(text(join(PKG, n))) && n !== 'engine_ports.ts')
  expect(callers).toEqual([])
  expect(text(join(PKG, 'engine_ports.ts')), 'engine_ports.ts calls exec').toMatch(/\bpi\.exec\s*\(/)
  expect(importsOf(join(PKG, 'engine_ports.ts')), 'engine_ports.ts names the Ports type of the core').toContain('./core/host_ports')
})

// A minimal reader of the `modules:` list of a boundary record: id and path.
function modulePaths(file: string): string[] {
  const body = text(file).split(/^modules:\s*$/m)[1] ?? ''
  return body.split(/^ {2}- id: /m).slice(1).map((block) => /^ {4}path: (.+)$/m.exec(block)?.[1]?.trim() ?? '')
}

test('the boundary records name each package source file as a module, and name no pi module whose file is gone', () => {
  const named = new Set(readdirSync(CONTEXTS).map((d) => join(CONTEXTS, d, 'boundary.yaml')).flatMap(modulePaths))
  for (const f of FILES) expect(named.has(`priority-dev/hosts/pi/${f}`), `a boundary record has a module with path priority-dev/hosts/pi/${f}`).toBe(true)
  const gone = [...named].filter((p) => p.startsWith('priority-dev/hosts/pi/') && !existsSync(join(REPO, p)))
  expect(gone).toEqual([])
})

test('boundary_check.py prints no uncovered line for the package files', () => {
  expect(FILES.filter((f) => !existsSync(join(PKG, f))), 'the files exist, so the check below ran on all of them').toEqual([])
  const paths = FILES.map((f) => `priority-dev/hosts/pi/${f}`)
  const out = execFileSync('uv', ['run', 'shared/boundary_check.py', '--paths', ...paths], { cwd: REPO, encoding: 'utf8' })
  expect(out.split('\n').filter((line) => line.startsWith('uncovered:'))).toEqual([])
})
