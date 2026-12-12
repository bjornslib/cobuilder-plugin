// evaluate: the policy decides one action. The first DENY wins, then the first ASK, then the first ALLOW. No match gives ASK.
// A rule that throws gives DENY with its rule id. Two guards (ADR-0053) turn an ALLOW for an action that reaches the child into an ASK.
import { createHash } from 'node:crypto'
import type { Reading } from '../cards_generation/reading'
import { PRIORITY_POLICY, type Policy, type Verdict } from './priority_policy'

export type Action = { kind: string; payload: Record<string, unknown>; author: 'orchestrator' | 'human' }

// `newest` is the newest Reading of the child, with its hash. `readingHash` is the hash of the Reading that the action answers.
export type State = { newest: { reading: Reading; readingHash: string } | null; readingHash: string; teamLeads?: string[] }

export type Decision = { verdict: Verdict; rule_id: string; policy_hash: string; action_hash: string; state_digest: string }

// The actions that reach the child. The others reach only the person, and the guards leave their verdict alone.
const REACHES_CHILD = new Set(['reply', 'continue', 'continue_until', 'approve_permission', 'deny_permission', 'pick_option', 'approve_gate', 'send_feedback', 'interrupt'])
const VERDICT_ORDER: Verdict[] = ['DENY', 'ASK', 'ALLOW']
const NO_MATCH = 'no-match'

const sortedKeys = (_key: string, value: unknown) =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value
const sha256 = (value: unknown): string => createHash('sha256').update(JSON.stringify(value, sortedKeys)).digest('hex')

// The first rule of each verdict that applies to the action. A rule that throws counts as a DENY rule at its place in the list.
function firstMatches(action: Action, state: State, policy: Policy): Partial<Record<Verdict, string>> {
  const first: Partial<Record<Verdict, string>> = {}
  for (const rule of policy.rules) {
    if (!rule.kinds.includes(action.kind)) continue
    try {
      if (rule.when === undefined || rule.when(action, state)) first[rule.verdict] ??= rule.id
    } catch {
      first.DENY ??= rule.id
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
  const verdict = VERDICT_ORDER.find((candidate) => first[candidate] !== undefined)
  let decided: { verdict: Verdict; rule_id: string } = verdict === undefined ? { verdict: 'ASK', rule_id: NO_MATCH } : { verdict, rule_id: first[verdict] as string }
  if (decided.verdict === 'ALLOW' && REACHES_CHILD.has(action.kind)) {
    if (state.newest?.reading.stop_kind === 'question') decided = { verdict: 'ASK', rule_id: 'guard-question-stop' }
    else if (!holds(state)) decided = { verdict: 'ASK', rule_id: 'guard-allow-conditions' }
  }
  const rules = policy.rules.map((rule) => [rule.id, rule.kinds, rule.verdict, rule.when?.toString() ?? null])
  return {
    ...decided,
    policy_hash: sha256([policy.version, rules]),
    action_hash: sha256([action.kind, action.payload]),
    state_digest: sha256([state.newest, state.readingHash, state.teamLeads ?? null]),
  }
}
