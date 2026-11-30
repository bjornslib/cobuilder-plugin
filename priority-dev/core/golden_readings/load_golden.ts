// Gives every golden reading file of this folder. One static import for each file, so a host that may import no json
// and read no file still gets the whole set. A file added to the folder is also added here: load_golden.test.ts checks it.
import abstain from './abstain'
import failed from './failed'
import noDigest from './no-digest'
import notifyOnly from './notify-only'
import questionStop from './question-stop'
import scoreUnproven from './score-unproven'
import turnEnd from './turn-end'

export type GoldenCase = {
  name: string
  reading: Record<string, any>
  act: Record<string, any>
  mark: Record<string, any> | null
  live: boolean
  expected: { card: Record<string, any>; draft: { text: string; steps: number[] } }
}

const FILES: Record<string, Omit<GoldenCase, 'name'>> = {
  abstain,
  failed,
  'no-digest': noDigest,
  'notify-only': notifyOnly,
  'question-stop': questionStop,
  'score-unproven': scoreUnproven,
  'turn-end': turnEnd,
}

export function loadGolden(): GoldenCase[] {
  return Object.entries(FILES).map(([name, golden]) => ({ name, ...golden }))
}
