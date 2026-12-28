// The kind `board-steer` (contracts.md "The fixed steer", "Policy action"): the fixed line that the host sends a team lead that a post names.
//   The file rule board-steer allows it. The core rule lead-waits-for-engineer asks, and unknown-team-lead denies.
//   It is not a steer of the orchestrator, and the two ADR-0053 guards leave its verdict alone.
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { CHILD, holdingReading, NEWEST_HASH, stateOf, steer, type Reading, type State } from '../test_support/policy_scenes'
import { evaluate, type Action } from './evaluate'
import { parsePolicyFile, type FileRule } from './policy_file'
import { leadWaitsForEngineer, policyFromFile, PRIORITY_POLICY, type Policy } from './priority_policy'

const RULE: FileRule = { id: 'board-steer', kinds: ['board-steer'], verdict: 'ALLOW' }
const POLICY_TEXT = readFileSync(new URL('./priority-policy.json', import.meta.url), 'utf8')
const realPolicy = (): Policy => policyFromFile(parsePolicyFile(POLICY_TEXT))

const boardSteer = (childId: string = CHILD): Action => ({
  kind: 'board-steer',
  payload: { childId, threadId: 'thread-1', lastMessageId: 'message-1', text: 'Read board thread thread-1' },
  author: 'host',
})

const NO_JUDGEMENT = { status: null, needs_human: null, priority: null, steps: [], abstain: { reason: 'model_error', detail: '404 page not found' } }

const decide = (state: State, policy: Policy = realPolicy(), act: Action = boardSteer()) => evaluate(act, state, policy)

/** The newest Reading of the lead: it holds, with `patch` and `resultPatch` over it. */
const leadState = async (patch: Reading = {}, resultPatch: Reading = {}): Promise<State> => stateOf(await holdingReading(patch, resultPatch))

describe('the policy file holds the rule board-steer', () => {
  test('as data, with no scope', () => {
    expect(parsePolicyFile(POLICY_TEXT).rules.find((rule) => rule.id === 'board-steer')).toEqual(RULE)
  })
})

describe('board-steer is ALLOW for a known team lead that does not wait', () => {
  test('with no newest Reading', () => {
    expect(decide(stateOf(null))).toMatchObject({ verdict: 'ALLOW', rule_id: 'board-steer' })
  })

  test('with the default policy', () => {
    expect(evaluate(boardSteer(), stateOf(null), PRIORITY_POLICY)).toMatchObject({ verdict: 'ALLOW', rule_id: 'board-steer' })
  })

  test.each<[string, Reading, Reading]>([
    ['a turn end with needs_human false', {}, {}],
    ['score_holds false, as the guards do not apply', { score_holds: false }, {}],
    ['an abstain with needs_human false', {}, { abstain: { reason: 'no_actionable_stop' } }],
    ['a failed read', { state: 'failed', result: undefined }, {}],
    ['an abstention with no judgement, as when the model of the reading fails', {}, NO_JUDGEMENT],
  ])('after %s', async (_name, patch, resultPatch) => {
    expect(decide(await leadState(patch, resultPatch))).toMatchObject({ verdict: 'ALLOW', rule_id: 'board-steer' })
  })

  test('while the answer switch is off (orchestrator-reply at ASK)', () => {
    const file = parsePolicyFile(POLICY_TEXT)
    const off = policyFromFile({ ...file, rules: file.rules.map((rule) => (rule.id === 'orchestrator-reply' ? { ...rule, verdict: 'ASK' as const } : rule)) })
    expect(decide(stateOf(null), off)).toMatchObject({ verdict: 'ALLOW', rule_id: 'board-steer' })
  })
})

describe('board-steer is ASK for a team lead that waits on the engineer', () => {
  test.each<[string, Reading, Reading]>([
    ['needs_human true', {}, { needs_human: true }],
    ['needs_human null', {}, { needs_human: null }],
    ['a question stop', { stop_kind: 'question' }, {}],
    ['an abstention on a question stop', { stop_kind: 'question' }, NO_JUDGEMENT],
  ])('after %s', async (_name, patch, resultPatch) => {
    expect(decide(await leadState(patch, resultPatch))).toMatchObject({ verdict: 'ASK', rule_id: 'lead-waits-for-engineer' })
  })

  test('the sleep rule still counts an abstention with no judgement as a wait', async () => {
    expect(leadWaitsForEngineer((await leadState({}, NO_JUDGEMENT)).newest)).toBe(true)
  })

  test('the rule leaves a reply of the orchestrator alone', async () => {
    const state = await leadState({}, { needs_human: true })
    const reply = steer({ text: 'My own words.', readingHash: NEWEST_HASH }, 'reply')
    expect(evaluate(reply, state, realPolicy())).toMatchObject({ verdict: 'ALLOW', rule_id: 'orchestrator-reply' })
  })
})

describe('board-steer is DENY for a child that is not a team lead', () => {
  test.each<[string, Partial<State>]>([
    ['the child is not in teamLeads', { teamLeads: ['team-lead-1'] }],
    ['the state names no team leads', { teamLeads: undefined }],
  ])('when %s', (_name, extra) => {
    expect(decide(stateOf(null, extra))).toMatchObject({ verdict: 'DENY', rule_id: 'unknown-team-lead' })
  })

  test('also when its newest Reading waits on the engineer', async () => {
    const state = await leadState({}, { needs_human: true })
    expect(decide(state, realPolicy(), boardSteer('team-lead-unknown'))).toMatchObject({ verdict: 'DENY', rule_id: 'unknown-team-lead' })
  })
})

describe('the rules of the engineer apply to board-steer', () => {
  test.each(['DENY', 'ASK'] as const)('an unscoped %s rule of the file wins over the ALLOW', (verdict) => {
    const policy = policyFromFile({ version: 1, rules: [RULE, { id: 'no-wakes', kinds: ['board-steer'], verdict }] })
    expect(decide(stateOf(null), policy)).toMatchObject({ verdict, rule_id: 'no-wakes' })
  })

  test('a file with no rule for it gives ASK', () => {
    expect(decide(stateOf(null), policyFromFile({ version: 1, rules: [] }))).toMatchObject({ verdict: 'ASK', rule_id: 'no-match' })
  })
})
