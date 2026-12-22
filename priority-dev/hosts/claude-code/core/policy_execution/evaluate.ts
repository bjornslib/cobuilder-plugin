// evaluate: the policy decides one action. The first DENY wins, then the first ASK, then the first DECIDE, then the first ALLOW. No match gives ASK.
// A DECIDE rule gives ASK with its decider: the host asks the decider, and evaluate stays pure and sync.
// A rule that throws gives DENY with its rule id. Two guards (ADR-0053) turn an ALLOW or a DECIDE for an action that reaches the child into an ASK
// with no decider, unless a rule with scope "steer" gave it: the engineer let the orchestrator answer for him in the policy file (ADR-0054).
import { createHash } from 'node:crypto'
import type { Reading } from '../cards_generation/reading'
import type { DeciderRule, RuleVerdict } from './policy_file'
import { PRIORITY_POLICY, type Policy, type Rule, type Verdict } from './priority_policy'
import { isSteer } from './unpressed_steer_decisions/unpressed_steer_rules'

export type Action = { kind: string; payload: Record<string, unknown>; author: 'orchestrator' | 'human' | 'host' }

// `newest` is the newest Reading of the child, with its hash. `readingHash` is the hash of the Reading that the action answers.
export type State = { newest: { reading: Reading; readingHash: string } | null; readingHash: string; teamLeads?: string[] }

export type Decision = { verdict: Verdict; rule_id: string; policy_hash: string; action_hash: string; state_digest: string; decider?: DeciderRule }

// The actions that reach the child. The others reach only the person, and the guards leave their verdict alone.
const REACHES_CHILD = new Set(['reply', 'continue', 'continue_until', 'approve_permission', 'deny_permission', 'pick_option', 'approve_gate', 'send_feedback', 'interrupt'])
const VERDICT_ORDER: RuleVerdict[] = ['DENY', 'ASK', 'DECIDE', 'ALLOW']
const NO_MATCH = 'no-match'

// A rule that won its verdict. A rule that throws wins DENY, and its verdict and decider are those of the DENY.
type Match = Pick<Rule, 'id' | 'verdict' | 'scope' | 'decider'>

const sortedKeys = (_key: string, value: unknown) =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value
const sha256 = (value: unknown): string => createHash('sha256').update(JSON.stringify(value, sortedKeys)).digest('hex')

// The first rule of each verdict that applies to the action. A rule that throws counts as a DENY rule at its place in the list.
// A rule with scope "steer" applies only to a steer that the orchestrator wrote.
function firstMatches(action: Action, state: State, policy: Policy): Partial<Record<RuleVerdict, Match>> {
  const first: Partial<Record<RuleVerdict, Match>> = {}
  const orchestratorSteer = isSteer(action) && action.author === 'orchestrator'
  for (const rule of policy.rules) {
    if (!rule.kinds.includes(action.kind) || (rule.scope === 'steer' && !orchestratorSteer)) continue
    try {
      if (rule.when === undefined || rule.when(action, state)) first[rule.verdict] ??= rule
    } catch {
      first.DENY ??= { ...rule, verdict: 'DENY', decider: undefined }
    }
  }
  return first
}

// The newest Reading of the child, whose score holds, with no needs_human and no abstain.
function holds(state: State): boolean {
  const { newest } = state
  if (newest === null || newest.readingHash !== state.readingHash) return false
  const { reading } = newest
  return reading.score_holds === true && reading.result?.needs_human !== true && !reading.result?.abstain
}

export function evaluate(action: Action, state: State, policy: Policy = PRIORITY_POLICY): Decision {
  const first = firstMatches(action, state, policy)
  const winner = VERDICT_ORDER.map((candidate) => first[candidate]).find((rule) => rule !== undefined)
  let decided: { verdict: Verdict; rule_id: string; decider?: DeciderRule } =
    winner === undefined ? { verdict: 'ASK', rule_id: NO_MATCH } : winner.verdict === 'DECIDE' ? { verdict: 'ASK', rule_id: winner.id, decider: winner.decider } : { verdict: winner.verdict, rule_id: winner.id }
  if (winner !== undefined && (winner.verdict === 'ALLOW' || winner.verdict === 'DECIDE') && winner.scope !== 'steer' && REACHES_CHILD.has(action.kind)) {
    if (state.newest?.reading.stop_kind === 'question') decided = { verdict: 'ASK', rule_id: 'guard-question-stop' }
    else if (!holds(state)) decided = { verdict: 'ASK', rule_id: 'guard-allow-conditions' }
  }
  const rules = policy.rules.map((rule) => [rule.id, rule.kinds, rule.verdict, rule.scope ?? null, rule.when?.toString() ?? null, ...(rule.decider === undefined ? [] : [rule.decider])])
  return {
    ...decided,
    policy_hash: sha256([policy.version, rules]),
    action_hash: sha256([action.kind, action.payload]),
    state_digest: sha256([state.newest, state.readingHash, state.teamLeads ?? null]),
  }
}
