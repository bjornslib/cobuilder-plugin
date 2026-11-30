// The queue reader reads no global clock, process, or file: the three ports are the only way in.
// This is a source check of host_ports.ts and queue_reader/*.ts (the epic names it a grep check).
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const CORE = fileURLToPath(new URL('..', import.meta.url))
const WANTED = ['host_ports.ts', 'queue_reader/priority_process.ts', 'queue_reader/pending_record.ts', 'queue_reader/reader_queue.ts']

// The code of a file with its comments cut, so a comment may name what the code must not use.
const code = (file: string) => readFileSync(join(CORE, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

const FORBIDDEN: [RegExp, string][] = [
  [/\bDate\b/, 'the global Date (use ClockPort.now)'],
  [/\bperformance\b\s*\./, 'the global performance clock'],
  [/\bset(Timeout|Interval|Immediate)\b/, 'a global timer (use ClockPort.every)'],
  [/(^|[^.\w])process\s*\.\s*(env|argv|cwd|exit|stdout|stderr|platform|nextTick)\b/m, 'the global process'],
  [/\bchild_process\b|\bspawn\(|\bexecFile?\(|\bBun\b|\bDeno\b/, 'a process spawn (use ProcessPort.run)'],
  [/\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b/, 'a network call'],
  [/\brequire\s*\(|\bimport\s*\(/, 'a dynamic load'],
]

test('slice 11 puts host_ports and the three queue_reader modules in the core', () => {
  for (const file of WANTED) expect(existsSync(join(CORE, file)), `core/${file}`).toBe(true)
  const moduleFiles = readdirSync(join(CORE, 'queue_reader')).filter((n) => /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n))
  expect(moduleFiles.sort(), 'queue_reader holds these modules and no other').toEqual(['pending_record.ts', 'priority_process.ts', 'reader_queue.ts'])
})

test('no queue_reader or host_ports source reads a global clock, process, file, or network', () => {
  const found: string[] = []
  for (const file of WANTED.filter((f) => existsSync(join(CORE, f)))) {
    for (const [pattern, what] of FORBIDDEN) if (pattern.test(code(file))) found.push(`${file} uses ${what}`)
  }
  expect(found).toEqual([])
  expect(WANTED.every((f) => existsSync(join(CORE, f))), 'every file exists, so the check above ran on all of them').toBe(true)
})

test('every import of a queue_reader or host_ports source is a relative path inside the core', () => {
  const found: string[] = []
  for (const file of WANTED.filter((f) => existsSync(join(CORE, f)))) {
    for (const match of code(file).matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)) {
      const target = match[1] as string
      if (!target.startsWith('.') || target.includes('..' + '/..')) found.push(`${file} imports ${target}`)
    }
  }
  expect(found).toEqual([])
  expect(WANTED.every((f) => existsSync(join(CORE, f)))).toBe(true)
})

test('host_ports.ts exports the three ports and the Ports record as types', () => {
  const text = existsSync(join(CORE, 'host_ports.ts')) ? code('host_ports.ts') : ''
  for (const name of ['ProcessPort', 'StorePort', 'ClockPort', 'Ports']) expect(text, `host_ports.ts exports ${name}`).toMatch(new RegExp(`export (type|interface) ${name}\\b`))
  expect(text, 'host_ports.ts has no runtime code').not.toMatch(/\bexport (const|let|var|function|class)\b/)
})
