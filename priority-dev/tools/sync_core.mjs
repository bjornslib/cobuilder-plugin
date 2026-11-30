// Copies priority-dev/core into each host that vendors it, as real files (`npm run sync-core`).
// The engine of a plugin follows no link that leaves the plugin folder, so the host holds a committed copy.
// The copy leaves out node_modules, test_support, and every *.test.ts(x): the core tests run in the core workspace only.
// core/vendored_copy.test.ts fails on any difference between the source and a copy.
import { cpSync, rmSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const CORE = join(ROOT, 'core')
const HOSTS = ['claude-code', 'pi']

const kept = (source) => {
  const name = basename(source)
  return name !== 'node_modules' && name !== 'test_support' && !/\.test\.tsx?$/.test(name)
}

for (const host of HOSTS) {
  const copy = join(ROOT, 'hosts', host, 'core')
  rmSync(copy, { recursive: true, force: true })
  cpSync(CORE, copy, { recursive: true, filter: kept })
  console.log(`hosts/${host}/core written from core`)
}
