// Slice 11 moves the CLI runner, the pending record, and the queue out of the Claude Code plugin and into the core.
// These checks read the structure that the plugin and the boundary records must have after the move: which files exist,
// which imports resolve, and which paths a record names. They do not read wording. The plugin's behavior is pinned by its own test files.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const DEV = join(fileURLToPath(new URL('..', import.meta.url)), '..')
const REPO = join(DEV, '..')
const HOOKS = join(DEV, 'hosts', 'claude-code', 'hooks')
const CONTEXTS = join(REPO, 'docs', 'architecture', 'contexts')

const NEW_FILES = [
  'priority-dev/core/host_ports.ts',
  'priority-dev/core/queue_reader/priority_process.ts',
  'priority-dev/core/queue_reader/pending_record.ts',
  'priority-dev/core/queue_reader/reader_queue.ts',
  'priority-dev/hosts/claude-code/hooks/engine_ports.ts',
]

const text = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const importsOf = (path: string) => [...text(path).matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)].map((m) => m[1] as string)
const semver = (v: string) => v.split('.').map(Number) as [number, number, number]
const newer = (a: string, b: string) => {
  const [x, y] = [semver(a), semver(b)]
  return x[0] !== y[0] ? x[0] > y[0] : x[1] !== y[1] ? x[1] > y[1] : x[2] > y[2]
}

test('the plugin no longer holds cli.ts or pending.ts, and no hook file imports them', () => {
  expect(existsSync(join(HOOKS, 'cli.ts')), 'hooks/cli.ts is deleted').toBe(false)
  expect(existsSync(join(HOOKS, 'pending.ts')), 'hooks/pending.ts is deleted').toBe(false)
  const importers = readdirSync(HOOKS)
    .filter((n) => /\.tsx?$/.test(n))
    .filter((n) => importsOf(join(HOOKS, n)).some((target) => /^\.\/(cli|pending)$/.test(target)))
  expect(importers).toEqual([])
})

test('hooks/engine_ports.ts exists, and it builds the core Ports from the engine', () => {
  const file = join(HOOKS, 'engine_ports.ts')
  expect(existsSync(file), 'hooks/engine_ports.ts').toBe(true)
  expect(importsOf(file), 'it names the Ports type of the core').toContain('../core/host_ports')
  expect(text(file), 'the engine calls sit in this file: process, store, and clock').toMatch(/\.process\.run\b/)
  expect(text(file)).toMatch(/\.store\.(get|set|delete|keys)\b/)
  expect(text(file)).toMatch(/\.clock\.every\b/)
})

test('hooks/reader.ts takes the queue from the core and the ports from engine_ports, and no longer runs the CLI', () => {
  const reader = join(HOOKS, 'reader.ts')
  const targets = importsOf(reader)
  expect(targets).toContain('../core/queue_reader/reader_queue')
  expect(targets).toContain('./engine_ports')
  expect(text(reader), 'the plugin calls no process itself').not.toMatch(/\.process\.run\b/)
  expect(text(reader), 'the queue state lives in the core').not.toMatch(/^(let|const) (busy|waiting|onQuestion)\b/m)
})

test('every import of a hook file resolves to a file of the plugin', () => {
  const missing: string[] = []
  for (const name of readdirSync(HOOKS).filter((n) => /\.tsx?$/.test(n))) {
    for (const target of importsOf(join(HOOKS, name)).filter((t) => t.startsWith('.'))) {
      const base = join(HOOKS, target)
      if (!['.ts', '.tsx', '.d.ts', '/index.d.ts', '/index.ts'].some((ext) => existsSync(base + ext)) && !existsSync(base)) missing.push(`${name} imports ${target}`)
    }
  }
  expect(missing).toEqual([])
})

test('the plugin version is raised above 0.4.7 in plugin.json and in the marketplace, and the two match', () => {
  const plugin = JSON.parse(readFileSync(join(DEV, 'hosts', 'claude-code', '.claude-plugin', 'plugin.json'), 'utf8')) as { version: string }
  const market = JSON.parse(readFileSync(join(DEV, '.claude-plugin', 'marketplace.json'), 'utf8')) as { plugins: { name: string; version: string }[] }
  const listed = market.plugins.find((p) => p.name === 'cobuilder-priority')
  expect(newer(plugin.version, '0.4.7'), `plugin.json version ${plugin.version}`).toBe(true)
  expect(listed?.version, 'marketplace.json lists the same version').toBe(plugin.version)
})

// A minimal reader of the `modules:` list of a boundary record: id, path, allowed_outbound.
function modulesOf(file: string): { id: string; path: string; out: string[] }[] {
  const body = text(file).split(/^modules:\s*$/m)[1] ?? ''
  return body
    .split(/^ {2}- id: /m)
    .slice(1)
    .map((block) => ({
      id: block.split('\n')[0]?.trim() ?? '',
      path: /^ {4}path: (.+)$/m.exec(block)?.[1]?.trim() ?? '',
      out: (/^ {4}allowed_outbound: \[(.*)\]/m.exec(block)?.[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    }))
}

const recordFiles = () => readdirSync(CONTEXTS).map((d) => join(CONTEXTS, d, 'boundary.yaml')).filter((f) => existsSync(f))

test('the boundary records name each new file as a module, and name no module whose file is gone', () => {
  const modules = recordFiles().flatMap(modulesOf)
  const named = new Set(modules.map((m) => m.path))
  for (const file of NEW_FILES) expect(named.has(file), `a boundary record has a module with path ${file}`).toBe(true)
  const gone = modules.filter((m) => m.path.startsWith('priority-dev/') && !existsSync(join(REPO, m.path))).map((m) => `${m.id}: ${m.path}`)
  expect(gone, 'every module path of a record exists on disk').toEqual([])
})

test('the boundary records hold the edge from the plugin reader to a core module, and no edge from a core module to a host module', () => {
  const modules = recordFiles().flatMap(modulesOf)
  const core = new Set(modules.filter((m) => m.path.startsWith('priority-dev/core/')).map((m) => m.id))
  const host = new Set(modules.filter((m) => m.path.startsWith('priority-dev/hosts/')).map((m) => m.id))
  const reader = modules.find((m) => m.path === 'priority-dev/hosts/claude-code/hooks/reader.ts')
  expect(core.size, 'the records name core modules').toBeGreaterThan(0)
  expect(reader?.out.some((id) => core.has(id)), 'reader allows an outbound edge to a core module').toBe(true)
  const back = modules.filter((m) => core.has(m.id) && m.out.some((id) => host.has(id))).map((m) => m.id)
  expect(back, 'no core module has an outbound edge to a host module').toEqual([])
})

test('boundary_check.py prints no uncovered line for the new files', () => {
  const out = execFileSync('uv', ['run', 'shared/boundary_check.py', '--paths', ...NEW_FILES], { cwd: REPO, encoding: 'utf8' })
  expect(out.split('\n').filter((line) => line.startsWith('uncovered:'))).toEqual([])
})
