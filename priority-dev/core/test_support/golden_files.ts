// RED support: reads the golden reading files straight from disk, so a core test does not depend on load_golden.ts.
// A golden file is every .ts file of the folder but the loader and the tests.
import { readdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const GOLDEN_DIR = join(fileURLToPath(new URL('..', import.meta.url)), 'golden_readings')

export type GoldenFile = {
  name: string
  reading: Record<string, any>
  act: Record<string, any>
  mark: Record<string, any> | null
  live: boolean
  expected: { card: Record<string, any>; draft: { text: string; steps: number[] } }
}

export const goldenNames = (): string[] =>
  readdirSync(GOLDEN_DIR)
    .filter((file) => file.endsWith('.ts') && file !== 'load_golden.ts' && !file.endsWith('.test.ts'))
    .map((file) => basename(file, '.ts'))
    .sort()

export async function goldenFiles(): Promise<GoldenFile[]> {
  return Promise.all(goldenNames().map(async (name) => ({ name, ...(await import(/* @vite-ignore */ join(GOLDEN_DIR, `${name}.ts`))).default })))
}
