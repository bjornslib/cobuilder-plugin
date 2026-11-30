// The core holds no host engine: not in its dependencies and not in an import of its source.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const CORE = fileURLToPath(new URL('.', import.meta.url))
const ENGINE = /^(claude-code(\/|$)|@earendil-works\/|omp(\/|$)|@oh-my-pi\/|react$|ink$)/

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (name === 'node_modules' || name === 'test_support') return []
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : []
  })
}

test('the core package is a workspace with a test script and no host engine in its dependencies', () => {
  const manifest = JSON.parse(readFileSync(join(CORE, 'package.json'), 'utf8'))
  expect(manifest.scripts?.test).toBeTruthy()
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    for (const name of Object.keys(manifest[field] ?? {})) expect(name, `${field} of core/package.json`).not.toMatch(ENGINE)
  }
  const root = JSON.parse(readFileSync(join(CORE, '..', 'package.json'), 'utf8'))
  expect(root.workspaces).toContain('core')
})

test('slice 10 puts its six modules and the golden loader in the core', () => {
  const files = sourceFiles(CORE).map((path) => relative(CORE, path)).sort()
  for (const wanted of ['reading', 'plain_names', 'answer_labels', 'draft_text', 'act_state', 'card_view']) {
    expect(files, `cards_generation/${wanted}.ts`).toContain(`cards_generation/${wanted}.ts`)
  }
  expect(files).toContain('golden_readings/load_golden.ts')
})

test('no core source file imports a host engine', () => {
  const found: string[] = []
  for (const path of sourceFiles(CORE)) {
    const text = readFileSync(path, 'utf8')
    for (const match of text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      if (ENGINE.test(match[1] as string)) found.push(`${relative(CORE, path)} imports ${match[1]}`)
    }
  }
  expect(found).toEqual([])
})
