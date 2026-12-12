// The policy of priority.dev: the rules of priority-policy.json, and the rules of the unpressed steer.
import { readFileSync } from 'node:fs'
import type { Action, State } from './evaluate'
import { isSteer, UNPRESSED_STEER_RULES } from './unpressed_steer_decisions/unpressed_steer_rules'

export type Verdict = 'ALLOW' | 'ASK' | 'DENY'

// A rule gives its verdict to an action of one of its kinds, when `when` is absent or returns true.
export type Rule = { id: string; kinds: string[]; verdict: Verdict; when?: (action: Action, state: State) => boolean }
export type Policy = { version: 1; rules: Rule[] }

// The rules as data. The starting verdicts are those of schemas.md section 4. A kind with no rule gives ASK.
const FILE = JSON.parse(readFileSync(new URL('./priority-policy.json', import.meta.url), 'utf8')) as Policy

// A steer belongs to the rules of the unpressed steer, so the rules of the file apply to every other action.
const isNotSteer = (action: Action): boolean => !isSteer(action)

export const PRIORITY_POLICY: Policy = {
  version: 1,
  rules: [...UNPRESSED_STEER_RULES, ...FILE.rules.map((rule): Rule => ({ ...rule, when: isNotSteer }))],
}
