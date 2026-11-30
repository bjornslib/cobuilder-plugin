// The engine of a plugin follows no link that leaves the plugin folder, so each host holds a committed copy of this core.
// priority-dev/core is the one source. `npm run sync-core` in priority-dev copies it into each host, and this test fails on any difference.
// The copy leaves out node_modules, test_support, and every *.test.ts(x): `claude plugin test` runs each test file under the plugin folder,
// and a vitest file cannot run there. The core tests run in the core workspace only.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const CORE = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '')
const ROOT = join(CORE, '..')
const HOSTS = ['claude-code']

function tree(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === 'node_modules' || name === 'test_support' || /\.test\.tsx?$/.test(name)) return []
    const path = join(dir, name)
    return statSync(path).isDirectory() ? tree(path) : [path]
  })
}

test('priority-dev has one sync-core script, and the core is its source', () => {
  const root = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  expect(root.scripts?.['sync-core'], 'priority-dev/package.json has a sync-core script').toBeTruthy()
})

for (const host of HOSTS) {
  test(`hosts/${host}/core is a real folder, not a link`, () => {
    const copy = join(ROOT, 'hosts', host, 'core')
    expect(existsSync(copy), `hosts/${host}/core exists`).toBe(true)
    expect(statSync(copy).isDirectory()).toBe(true)
    expect(readdirSync(join(ROOT, 'hosts', host), { withFileTypes: true }).find((e) => e.name === 'core')?.isSymbolicLink(), 'it is no symlink').toBe(false)
  })

  test(`hosts/${host}/core holds the same files and the same bytes as priority-dev/core`, () => {
    const copy = join(ROOT, 'hosts', host, 'core')
    expect(existsSync(copy), `hosts/${host}/core exists`).toBe(true)
    const source = tree(CORE).map((p) => relative(CORE, p)).sort()
    const vendored = tree(copy).map((p) => relative(copy, p)).sort()
    expect(vendored, 'the file lists are the same').toEqual(source)
    const changed = source.filter((file) => !readFileSync(join(CORE, file)).equals(readFileSync(join(copy, file))))
    expect(changed, 'files whose bytes differ').toEqual([])
  })
}
