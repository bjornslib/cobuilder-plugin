// The kind `board-post` (ADR-0056, contracts.md "Policy action"): a post of the orchestrator on the board is a possible steer.
//   It names no child. The rule orchestrator-reply lists it, so the answer switch of the engineer decides it.
//   It reaches the board and not a child, so the two ADR-0053 guards leave its verdict alone.
import { describe, expect, test } from 'vitest'
import { action, CHILD, holdingReading, stateOf, steer, type State } from '../test_support/policy_scenes'
import { evaluate, type Action } from './evaluate'
import { policyFromFile, type Policy } from './priority_policy'
import { parsePolicyFile, type FileRule } from './policy_file'

const DECIDER = { url: 'https://decider.example/decide', timeout_ms: 800, allow_at: 0.9 }

/** A post on the board: the payload of the tool `board_post`, with no childId. */
const post: Action = { kind: 'board-post', payload: { action: 'post', channel_name: 'build', text: 'Take the session store.' }, author: 'orchestrator' }

// A state with no Reading: a post answers none.
const NO_READING: State = { newest: null, readingHash: '' }

const replyRule = (verdict: FileRule['verdict']): FileRule => ({
  id: 'orchestrator-reply',
  kinds: ['reply', 'board-post'],
  verdict,
  scope: 'steer',
  ...(verdict === 'DECIDE' ? { decider: DECIDER } : {}),
})
// The path of a real policy file: its text, parsed, then loaded.
const policyFromFileText = (rules: FileRule[]): Policy => policyFromFile(parsePolicyFile(JSON.stringify({ version: 1, rules })))
const policyWith = (verdict: FileRule['verdict']): Policy => policyFromFileText([replyRule(verdict)])

describe('evaluate decides a board-post of the orchestrator by the rule orchestrator-reply', () => {
  test('with the default policy it is ALLOW, with no Reading and no team lead in the state', () => {
    expect(evaluate(post, NO_READING)).toMatchObject({ verdict: 'ALLOW', rule_id: 'orchestrator-reply' })
  })

  test.each(['ALLOW', 'ASK', 'DENY'] as const)('a rule at %s gives that verdict', (verdict) => {
    expect(evaluate(post, NO_READING, policyWith(verdict))).toMatchObject({ verdict, rule_id: 'orchestrator-reply' })
  })

  test('a DECIDE rule gives ASK with its decider', () => {
    expect(evaluate(post, NO_READING, policyWith('DECIDE'))).toMatchObject({ verdict: 'ASK', rule_id: 'orchestrator-reply', decider: DECIDER })
  })

  test.each(['DENY', 'ASK'] as const)('an unscoped %s rule of the policy file wins over the ALLOW of orchestrator-reply', (verdict) => {
    const policy = policyFromFileText([replyRule('ALLOW'), { id: 'no-posts', kinds: ['board-post'], verdict }])
    expect(evaluate(post, NO_READING, policy)).toMatchObject({ verdict, rule_id: 'no-posts' })
  })

  test('an unscoped ALLOW rule cannot override orchestrator-reply at ASK', () => {
    const policy = policyFromFileText([replyRule('ASK'), { id: 'posts-pass', kinds: ['board-post'], verdict: 'ALLOW' }])
    expect(evaluate(post, NO_READING, policy)).toMatchObject({ verdict: 'ASK', rule_id: 'orchestrator-reply' })
  })

  test('an unscoped DENY rule for reply leaves a reply steer to a child alone', async () => {
    const policy = policyFromFileText([replyRule('ALLOW'), { id: 'no-replies', kinds: ['reply'], verdict: 'DENY' }])
    const state = stateOf(await holdingReading())
    expect(evaluate(steer({ text: 'My own words.' }, 'reply'), state, policy)).toMatchObject({ verdict: 'ALLOW', rule_id: 'orchestrator-reply' })
  })
})

describe('the other kinds decide as before', () => {
  test.each([
    ['a continue steer of the D1 step', steer(), 'ALLOW', 'steer-d1-continue'],
    ['a reply steer', steer({ text: 'My own words.' }, 'reply'), 'ALLOW', 'orchestrator-reply'],
    ['a reply with no childId', action('reply', { text: 'My own words.' }), 'ASK', 'no-match'],
    ['a continue with no childId', action('continue'), 'ALLOW', 'continue-nudge'],
    ['a steer to an unknown child', steer({ childId: `${CHILD}-x`, text: 'My own words.' }, 'reply'), 'DENY', 'unknown-team-lead'],
    ['a notify', action('notify'), 'ALLOW', 'person-only-allowed'],
  ])('%s', async (_name, act, verdict, rule_id) => {
    expect(evaluate(act, stateOf(await holdingReading()))).toMatchObject({ verdict, rule_id })
  })
})
