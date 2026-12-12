// Slice 19 (priority-dev-vision, E0): the Pi host sits in capability packages. This test pins the folder layout only.
// It reads the directory tree and the import lines. The behavior is pinned by the other test files of the package, and they keep their assertions.
// The package holds this file at its root: it tests the whole package, not one file.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const PKG = fileURLToPath(new URL('.', import.meta.url)).replace(/\/$/, '')
const REPO = join(PKG, '..', '..', '..')
const BASE_COMMIT = 'e2c2ddf0'
const BASE_TESTS_DIR = 'priority-dev/hosts/pi/tests'

const PACKAGES = ['stop_reading', 'reader_pane', 'question_hold', 'draft_sending']
const SUPPORT = 'test_support'
const ROOT_ENTRIES = ['index.ts', 'engine_ports.ts', 'core', 'package.json', 'README.md', 'node_modules']
const MAX_CODE_FILES = 7
// The description names one anchor file for each group. The other files may move to any group.
const ANCHORS = ['stop_reading/stop_reading.ts', 'reader_pane/reader_pane.ts', 'question_hold/question_hold.ts', 'draft_sending/send_draft.ts', 'test_support/fake_pi.ts', 'test_support/act_support.ts']

const isTest = (name: string) => /\.test\.tsx?$/.test(name)
const isCode = (name: string) => /\.tsx?$/.test(name)
const stem = (name: string) => name.replace(/\.test\.tsx?$/, '').replace(/\.tsx?$/, '')
const read = (path: string) => readFileSync(path, 'utf8')

// Every file below `dir`, as paths relative to the package. The vendored core and node_modules belong to other checks.
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === 'node_modules' || (dir === PKG && name === 'core')) return []
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [relative(PKG, path)]
  })
}

const files = () => walk(PKG)
const rootOf = (rel: string) => rel.split('/')[0] as string
const folderOf = (rel: string) => rel.split('/').slice(0, -1).join('/')
const nameOf = (rel: string) => rel.split('/').pop() as string
const sourcesOf = (all: string[]) => all.filter((f) => isCode(nameOf(f)) && !isTest(nameOf(f)))

test('the root holds only the entry file, the engine ports, the vendored core, the manifest, the README, and whole-package tests', () => {
  const rootNames = readdirSync(PKG).filter((n) => !ROOT_ENTRIES.includes(n) && !PACKAGES.includes(n) && n !== SUPPORT)
  expect(rootNames.filter((n) => !isTest(n)), 'root entries other than the five groups and whole-package tests').toEqual([])
  for (const required of ['index.ts', 'engine_ports.ts', 'package.json', 'README.md']) {
    expect(existsSync(join(PKG, required)), `root holds ${required}`).toBe(true)
  }
  expect(statSync(join(PKG, 'core')).isDirectory(), 'root holds the vendored core folder').toBe(true)
})

test('the only folders at the root are the five groups, the vendored core, and node_modules', () => {
  const dirs = readdirSync(PKG, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)
  expect(dirs.filter((d) => ![...PACKAGES, SUPPORT, 'core', 'node_modules'].includes(d))).toEqual([])
  for (const group of [...PACKAGES, SUPPORT]) {
    expect(dirs, `${group}/ exists`).toContain(group)
  }
})

test('the folder tests/ does not exist', () => {
  expect(existsSync(join(PKG, 'tests'))).toBe(false)
})

test('every source file and every test file outside the root sits directly in one of the five groups, with no deeper folder', () => {
  const placed = files().filter((f) => f.includes('/'))
  expect(placed.filter((f) => ![...PACKAGES, SUPPORT].includes(folderOf(f))), 'files in a folder that is not one of the five groups').toEqual([])
})

test('each anchor file named by the slice description sits in its group', () => {
  expect(ANCHORS.filter((a) => !existsSync(join(PKG, a)))).toEqual([])
})

test('every capability package holds seven code files or fewer, not counting tests', () => {
  const all = files()
  const counts = PACKAGES.map((p) => [p, sourcesOf(all).filter((f) => folderOf(f) === p).length] as const)
  expect(counts.filter(([, n]) => n > MAX_CODE_FILES), `packages over ${MAX_CODE_FILES} code files: ${JSON.stringify(counts)}`).toEqual([])
  expect(counts.filter(([, n]) => n === 0), 'a capability package with no code file').toEqual([])
})

test('test_support/ holds shared fakes and helpers only, and no test file', () => {
  const inSupport = files().filter((f) => folderOf(f) === SUPPORT)
  expect(inSupport.length, 'test_support/ holds files').toBeGreaterThan(0)
  expect(inSupport.filter((f) => isTest(nameOf(f)))).toEqual([])
})

test('no source file, except the root entry and engine ports, sits at the root', () => {
  const rootSources = sourcesOf(files()).filter((f) => !f.includes('/'))
  expect(rootSources.sort()).toEqual(['engine_ports.ts', 'index.ts'])
})

test('each test file outside the root sits beside the source file that it is named after', () => {
  const all = files()
  const sources = new Set(sourcesOf(all))
  const misplaced = all
    .filter((f) => f.includes('/') && isTest(nameOf(f)))
    .filter((f) => !sources.has(`${folderOf(f)}/${stem(nameOf(f))}.ts`) && !sources.has(`${folderOf(f)}/${stem(nameOf(f))}.tsx`))
  expect(misplaced, 'a <file>.test.ts in a folder with no <file>.ts').toEqual([])
})

test('a test at the root is a whole-package test: no source file outside the root carries its name', () => {
  const all = files()
  const sources = sourcesOf(all).filter((f) => f.includes('/'))
  const rootTests = all.filter((f) => !f.includes('/') && isTest(f))
  expect(rootTests.length, 'the root holds this file at least').toBeGreaterThan(0)
  const shouldMove = rootTests.filter((t) => sources.some((s) => stem(nameOf(s)) === stem(t)))
  expect(shouldMove, 'a root test whose file sits in a group: move it beside the file').toEqual([])
})

test('every test title of the old tests/ folder exists in the package as often as before, and every support file of tests/ still exists once', () => {
  const basePaths = execFileSync('git', ['ls-tree', '-r', '--name-only', BASE_COMMIT, '--', BASE_TESTS_DIR], { cwd: REPO, encoding: 'utf8' })
    .split('\n').filter(Boolean)
  expect(basePaths.length, 'the base commit holds the old tests/ folder').toBeGreaterThan(20)
  const titlesOf = (text: string) => [...text.matchAll(TITLE)].map((m) => m[2] as string)
  const count = (all: string[]) => all.reduce((acc, t) => acc.set(t, (acc.get(t) ?? 0) + 1), new Map<string, number>())
  const baseTitles = count(basePaths.filter((p) => isTest(p)).flatMap((p) => titlesOf(execFileSync('git', ['show', `${BASE_COMMIT}:${p}`], { cwd: REPO, encoding: 'utf8' }))))
  const nowTitles = count(files().filter((f) => isTest(nameOf(f)) && f !== 'package_layout.test.ts').flatMap((f) => titlesOf(read(join(PKG, f)))))
  const wrong = [...baseTitles].filter(([title, n]) => nowTitles.get(title) !== n).map(([title]) => title)
  expect(wrong, 'a test title that is gone or repeated: a test file may merge into the file it tests, but each title stays').toEqual([])
  const now = files().map(nameOf)
  const supports = basePaths.map(nameOf).filter((n) => !isTest(n))
  expect(supports.filter((n) => now.filter((m) => m === n).length !== 1), 'a support file that is gone or exists more than once').toEqual([])
})

test('every relative import of every package file resolves to a file', () => {
  const missing: string[] = []
  for (const rel of files().filter((f) => isCode(nameOf(f)))) {
    const from = join(PKG, folderOf(rel))
    for (const m of read(join(PKG, rel)).matchAll(/(?:from|import)\s+['"](\.[^'"]*)['"]/g)) {
      const base = join(from, m[1] as string)
      const found = ['', '.ts', '.tsx', '/index.ts'].some((ext) => existsSync(base + ext) && statSync(base + ext).isFile())
      if (!found) missing.push(`${rel} imports ${m[1]}`)
    }
  }
  expect(missing).toEqual([])
})

// test_support/ may reach priority-dev/core (the golden readings and the draft text): the vendored copy leaves out the support files of the core.
test('no code file outside test_support/ leaves the package folder, so the core arrives through the vendored core at the root', () => {
  const bad: string[] = []
  for (const rel of files().filter((f) => isCode(nameOf(f)) && folderOf(f) !== SUPPORT)) {
    const from = join(PKG, folderOf(rel))
    for (const m of read(join(PKG, rel)).matchAll(/(?:from|import)\s+['"](\.[^'"]*)['"]/g)) {
      const target = join(from, m[1] as string)
      if (relative(PKG, target).startsWith('..')) bad.push(`${rel} imports ${m[1]}`)
    }
  }
  expect(bad).toEqual([])
})

// The slice changes imports only: no test is added, dropped, or loosened. The check compares the old tests/ folder at the base commit
// with every test file now (this file excluded). The count of expect( calls and the sorted test titles must be equal.
// A reader that cannot parse a title counts it as a title of its own text, so a rename of a title fails the check by design.
const TITLE = /(?:^|[^\w.])(?:test|it)(?:\.\w+)?\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g
const EXPECT = /\bexpect\(/g
const measure = (sources: string[]) => {
  const titles: string[] = []
  let expects = 0
  for (const text of sources) {
    expects += (text.match(EXPECT) ?? []).length
    for (const m of text.matchAll(TITLE)) titles.push(m[2] as string)
  }
  return { expects, titles: titles.sort() }
}

test('no assertion changed: the tests hold the same test titles and the same number of expect( calls as the base commit', () => {
  const baseNames = execFileSync('git', ['ls-tree', '-r', '--name-only', BASE_COMMIT, '--', BASE_TESTS_DIR], { cwd: REPO, encoding: 'utf8' })
    .split('\n').filter((p) => /\.ts$/.test(p))
  const baseTexts = baseNames.filter((p) => isTest(p) || /_support\.ts$|fake_pi\.ts$/.test(p))
    .map((p) => execFileSync('git', ['show', `${BASE_COMMIT}:${p}`], { cwd: REPO, encoding: 'utf8' }))
  const nowTexts = files().filter((f) => f !== 'package_layout.test.ts' && (isTest(nameOf(f)) || /_support\.ts$|fake_pi\.ts$/.test(nameOf(f))))
    .map((f) => read(join(PKG, f)))
  const before = measure(baseTexts)
  const after = measure(nowTexts)
  expect(before.titles.length, 'the base commit holds titled tests').toBeGreaterThan(300)
  expect(after.titles).toEqual(before.titles)
  expect(after.expects).toBe(before.expects)
})
