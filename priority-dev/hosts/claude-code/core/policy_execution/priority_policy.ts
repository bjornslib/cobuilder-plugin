// The policy of priority.dev: the rules of priority-policy.json, and the rules of the unpressed steer.
import { readFileSync } from 'node:fs'
import type { Action, State } from './evaluate'
import { parsePolicyFile, type DeciderRule, type PolicyFile, type RuleVerdict } from './policy_file'
import { isSteer, UNPRESSED_STEER_RULES } from './unpressed_steer_decisions/unpressed_steer_rules'

export type Verdict = 'ALLOW' | 'ASK' | 'DENY'

// A rule gives its verdict to an action of one of its kinds, when `when` is absent or returns true.
// A rule with scope "steer" applies to a steer of the orchestrator, and its ALLOW or DECIDE passes without the two ADR-0053 guards.
// A rule with the verdict DECIDE carries a decider. evaluate gives ASK for it, with the decider, and the host asks the decider.
export type Rule = { id: string; kinds: string[]; verdict: RuleVerdict; scope?: 'steer'; decider?: DeciderRule; when?: (action: Action, state: State) => boolean }
export type Policy = { version: 1; rules: Rule[] }

// A file rule with no scope applies to every action that is not a steer to a child, as those steers belong to the rules of the unpressed steer.
// It applies to a `board-post` too: a post counts as a steer only for the rules with scope "steer".
// evaluate applies a file rule with scope "steer" only to a steer that the orchestrator wrote.
const isNotChildSteer = (action: Action): boolean => action.kind === 'board-post' || !isSteer(action)

/** The policy of the data of a policy file: the rules of the unpressed steer, then the rules of the file. */
export function policyFromFile(file: PolicyFile): Policy {
  return {
    version: 1,
    rules: [...UNPRESSED_STEER_RULES, ...file.rules.map((rule): Rule => (rule.scope === 'steer' ? { ...rule } : { ...rule, when: isNotChildSteer }))],
  }
}

// The rules as data. The starting verdicts are those of schemas.md section 4. A kind with no rule gives ASK.
const FILE: PolicyFile = parsePolicyFile(readFileSync(new URL('./priority-policy.json', import.meta.url), 'utf8'))

export const PRIORITY_POLICY: Policy = policyFromFile(FILE)
