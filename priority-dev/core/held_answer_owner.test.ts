// The held-answer rules have one definition, in cards_generation/held_question.ts. A host imports them.
// The scan covers the hosts that vendor this core. It leaves out their copies of it.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const OWNED = ['typedOr', 'answeredCount', 'allAnswered', 'answerOf', 'AskResult']
const DECLARATION = new RegExp(`^\\s*(?:export\\s+)?(?:async\\s+)?(?:function|const|let|type|interface|class)\\s+(${OWNED.join('|')})\\b`, 'gm')

function hostFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (name === 'node_modules' || name === 'core') return []
    if (statSync(path).isDirectory()) return hostFiles(path)
    return /\.tsx?$/.test(name) ? [path] : []
  })
}

test('no host declares a held-answer rule of the core again', () => {
  const found = ['claude-code', 'pi'].flatMap((host) =>
    hostFiles(join(ROOT, 'hosts', host)).flatMap((path) =>
      [...readFileSync(path, 'utf8').matchAll(DECLARATION)].map((m) => `${relative(ROOT, path)}: ${m[1]}`),
    ),
  )
  expect(found).toEqual([])
})
