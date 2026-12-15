// policy-deciders slice 3, a rule asks a decider: what `evaluate` does with a rule whose verdict is DECIDE.
//   evaluate stays pure and sync. For a winning DECIDE rule it returns { verdict: 'ASK', rule_id, decider }, with the decider of the rule.
//   The order of the verdicts is DENY, ASK, DECIDE, ALLOW. A DENY rule and an ASK rule win with no `decider` field.
//   Unless the rule has scope "steer", the two ADR-0053 guards run first, as if the rule were an ALLOW. A guard that gives ASK
//   leaves no `decider` field, because a decider cannot lift a guard. A DECIDE rule with scope "steer" skips the guards.
//   The policy hash covers the decider of each rule. A policy with no DECIDE rule keeps its hash and its decisions.
// The program design puts these tests in evaluate.test.ts. That file belongs to an earlier slice, so they sit here.
import { createHash } from 'node:crypto'
import { describe, expect, test } from 'vitest'
import { needModule } from '../test_support/need_module'
import {
  action,
  ALL_KINDS,
  BROKEN_CONDITIONS,
  holdingReading,
  NEWEST_HASH,
  REACHES_CHILD,
  steer,
  stateOf,
  type Action,
  type Policy,
  type Reading,
  type State,
} from '../test_support/policy_scenes'

type Decider = { url: string; timeout_ms: number; auth_env?: string; allow_at: number; deny_at?: number }
type TestRule = {
  id: string
  kinds: string[]
  verdict: 'ALLOW' | 'ASK' | 'DENY' | 'DECIDE'
  scope?: 'steer'
  decider?: Decider
  when?: (action: Action, state: State) => boolean
}
type TestPolicy = { version: 1; rules: TestRule[] }
type Decision = { verdict: string; rule_id: string; policy_hash: string; action_hash: string; state_digest: string; decider?: Decider }
type PolicyFile = { version: 1; rules: Omit<TestRule, 'when'>[] }

const DECIDER: Decider = { url: 'http://127.0.0.1:62610/decide', timeout_ms: 800, auth_env: 'DECIDER_KEY', allow_at: 0.9, deny_at: 0.2 }
const OWN_REPLY = 'Take the session store, it is the stated default.'
const SHA256 = /^[0-9a-f]{64}$/

const evaluateModule = () => needModule('policy_execution/evaluate', () => import('./evaluate'))
const policyModule = () => needModule('policy_execution/priority_policy', () => import('./priority_policy'))
const policyFileModule = () => needModule('policy_execution/policy_file', () => import('./policy_file'))

const rule = (id: string, verdict: TestRule['verdict'], extra: Partial<TestRule> = {}): TestRule => ({
  id,
  kinds: [...ALL_KINDS],
  verdict,
  ...(verdict === 'DECIDE' ? { decider: DECIDER } : {}),
  ...extra,
})
const policyOf = (...rules: TestRule[]): TestPolicy => ({ version: 1, rules })

async function run(act: Action, state: State, policy?: TestPolicy): Promise<Decision> {
  const { evaluate } = await evaluateModule()
  return (policy === undefined ? evaluate(act, state) : evaluate(act, state, policy as unknown as Policy)) as unknown as Decision
}

/** The policy that priority_policy.ts builds from the data of a policy file: the unpressed steer rules, then the file rules. */
async function fromFile(file: PolicyFile): Promise<TestPolicy> {
  const loaded = (await policyModule()) as Record<string, unknown>
  expect(typeof loaded.policyFromFile, 'priority_policy.ts exports policyFromFile(file)').toBe('function')
  return (loaded.policyFromFile as (file: PolicyFile) => unknown)(file) as TestPolicy
}

const fileOf = (...rules: PolicyFile['rules']): PolicyFile => ({ version: 1, rules })
const hasDecider = (decision: Decision) => Object.keys(decision).includes('decider')

/** A reply of the orchestrator that is not a steer: it has no childId. */
const plainReply = (): Action => action('reply', { text: OWN_REPLY })
/** A reply steer of the orchestrator on the newest Reading. */
const replySteer = (): Action => steer({ text: OWN_REPLY, readingHash: NEWEST_HASH }, 'reply')

describe('a DECIDE rule gives ASK with its decider', () => {
  test('the winning DECIDE rule gives ASK, its id, and the decider of the rule', async () => {
    const decision = await run(plainReply(), stateOf(await holdingReading()), policyOf(rule('decide-reply', 'DECIDE', { kinds: ['reply'] })))
    expect(decision).toMatchObject({ verdict: 'ASK', rule_id: 'decide-reply' })
    expect(decision.decider).toEqual(DECIDER)
  })

  test('the decision holds the verdict, the rule id, the three hashes, and the decider, and nothing else', async () => {
    const decision = await run(plainReply(), stateOf(await holdingReading()), policyOf(rule('decide-reply', 'DECIDE')))
    expect(Object.keys(decision).sort()).toEqual(['action_hash', 'decider', 'policy_hash', 'rule_id', 'state_digest', 'verdict'])
    expect(decision.policy_hash).toMatch(SHA256)
    expect(decision.action_hash).toMatch(SHA256)
  })

  test('the decider is the one of the winning rule, when other DECIDE rules come first for other kinds', async () => {
    const other: Decider = { url: 'http://127.0.0.1:1/other', timeout_ms: 100, allow_at: 0.5 }
    const policy = policyOf(rule('decide-continue', 'DECIDE', { kinds: ['continue'], decider: other }), rule('decide-reply', 'DECIDE', { kinds: ['reply'] }))
    expect((await run(plainReply(), stateOf(await holdingReading()), policy)).decider).toEqual(DECIDER)
  })

  test('the first DECIDE rule of the list names the decision, with its own decider', async () => {
    const second: Decider = { url: 'http://127.0.0.1:2/second', timeout_ms: 50, allow_at: 0.7 }
    const policy = policyOf(rule('decide-1', 'DECIDE'), rule('decide-2', 'DECIDE', { decider: second }))
    const decision = await run(plainReply(), stateOf(await holdingReading()), policy)
    expect(decision).toMatchObject({ verdict: 'ASK', rule_id: 'decide-1' })
    expect(decision.decider).toEqual(DECIDER)
  })

  test('evaluate stays sync: it returns the decision, not a promise, and leaves the policy alone', async () => {
    const { evaluate } = await evaluateModule()
    const policy = policyOf(rule('decide-reply', 'DECIDE'))
    const before = JSON.stringify(policy)
    const decision = evaluate(plainReply(), stateOf(await holdingReading()), policy as unknown as Policy)
    expect(decision).not.toBeInstanceOf(Promise)
    expect((decision as unknown as Decision).verdict).toBe('ASK')
    expect(JSON.stringify(policy)).toBe(before)
  })

  test('the same input twice gives the same decision', async () => {
    const policy = policyOf(rule('decide-reply', 'DECIDE'))
    const state = stateOf(await holdingReading())
    expect(await run(plainReply(), structuredClone(state), policy)).toEqual(await run(plainReply(), state, policy))
  })

  test('a DECIDE rule applies only to its kinds, and only when its `when` returns true', async () => {
    const state = stateOf(await holdingReading())
    const byKind = policyOf(rule('decide-reply', 'DECIDE', { kinds: ['reply'] }))
    expect(await run(action('continue'), state, byKind)).toMatchObject({ verdict: 'ASK', rule_id: 'no-match' })
    const byWhen = (open: boolean) => policyOf(rule('decide-reply', 'DECIDE', { when: () => open }))
    expect(hasDecider(await run(plainReply(), state, byWhen(false)))).toBe(false)
    expect((await run(plainReply(), state, byWhen(false))).rule_id).toBe('no-match')
    expect((await run(plainReply(), state, byWhen(true))).decider).toEqual(DECIDER)
  })

  test('a decision of a rule with another verdict has no decider field', async () => {
    const state = stateOf(await holdingReading())
    for (const verdict of ['ALLOW', 'ASK', 'DENY'] as const) {
      expect(hasDecider(await run(action('notify'), state, policyOf(rule(`only-${verdict}`, verdict)))), verdict).toBe(false)
    }
    expect(hasDecider(await run(action('notify'), state, policyOf())), 'no match').toBe(false)
  })

  test('a DECIDE rule for an action that reaches only the person gives ASK with the decider: the guards leave it alone', async () => {
    const state = stateOf(await holdingReading({ stop_kind: 'question' }, { needs_human: true }))
    const decision = await run(action('notify'), state, policyOf(rule('decide-notify', 'DECIDE', { kinds: ['notify'] })))
    expect(decision).toMatchObject({ verdict: 'ASK', rule_id: 'decide-notify' })
    expect(decision.decider).toEqual(DECIDER)
  })
})

describe('the order is DENY, ASK, DECIDE, ALLOW', () => {
  const lists = (a: TestRule, b: TestRule): [string, TestRule[]][] => [
    ['first', [a, b]],
    ['second', [b, a]],
  ]

  for (const [place, rules] of lists(rule('decide', 'DECIDE'), rule('deny', 'DENY'))) {
    test(`a DENY rule beats a DECIDE rule that comes ${place}: DENY, no decider field`, async () => {
      const decision = await run(plainReply(), stateOf(await holdingReading()), policyOf(...rules))
      expect(decision).toMatchObject({ verdict: 'DENY', rule_id: 'deny' })
      expect(hasDecider(decision)).toBe(false)
    })
  }

  for (const [place, rules] of lists(rule('decide', 'DECIDE'), rule('ask', 'ASK'))) {
    test(`an ASK rule beats a DECIDE rule that comes ${place}: the id of the ASK rule, no decider field`, async () => {
      const decision = await run(plainReply(), stateOf(await holdingReading()), policyOf(...rules))
      expect(decision).toMatchObject({ verdict: 'ASK', rule_id: 'ask' })
      expect(hasDecider(decision)).toBe(false)
    })
  }

  for (const [place, rules] of lists(rule('decide', 'DECIDE'), rule('allow', 'ALLOW'))) {
    test(`a DECIDE rule beats an ALLOW rule that comes ${place}: ASK with the decider`, async () => {
      const decision = await run(plainReply(), stateOf(await holdingReading()), policyOf(...rules))
      expect(decision).toMatchObject({ verdict: 'ASK', rule_id: 'decide' })
      expect(decision.decider).toEqual(DECIDER)
    })
  }

  test('with a DENY, an ASK, a DECIDE, and an ALLOW rule in any order, the DENY wins, then the ASK, then the DECIDE', async () => {
    const all = [rule('deny', 'DENY'), rule('ask', 'ASK'), rule('decide', 'DECIDE'), rule('allow', 'ALLOW')]
    const state = stateOf(await holdingReading())
    const orders = [all, [...all].reverse(), [all[2], all[3], all[1], all[0]], [all[3], all[2], all[0], all[1]]]
    for (const rules of orders) {
      expect((await run(plainReply(), state, policyOf(...rules))).rule_id, rules.map((r) => r.id).join(',')).toBe('deny')
      const noDeny = rules.filter((r) => r.id !== 'deny')
      expect((await run(plainReply(), state, policyOf(...noDeny))).rule_id, noDeny.map((r) => r.id).join(',')).toBe('ask')
      const noAsk = noDeny.filter((r) => r.id !== 'ask')
      const decision = await run(plainReply(), state, policyOf(...noAsk))
      expect(decision.rule_id, noAsk.map((r) => r.id).join(',')).toBe('decide')
      expect(decision.decider).toEqual(DECIDER)
    }
  })

  test('a DECIDE rule that throws gives DENY with its id and no decider field', async () => {
    const boom = () => {
      throw new Error('boom')
    }
    const decision = await run(plainReply(), stateOf(await holdingReading()), policyOf(rule('boom', 'DECIDE', { when: boom })))
    expect(decision).toMatchObject({ verdict: 'DENY', rule_id: 'boom' })
    expect(hasDecider(decision)).toBe(false)
  })
})

describe('the two ADR-0053 guards run before a DECIDE rule that has no steer scope', () => {
  const decideAll = () => policyOf(rule('decide-all', 'DECIDE'))

  test('a Reading that every guard accepts gives ASK with the rule id of the DECIDE rule, not a guard id', async () => {
    const decision = await run(action('continue'), stateOf(await holdingReading()), decideAll())
    expect(decision.rule_id).toBe('decide-all')
    expect(decision.decider).toEqual(DECIDER)
  })

  for (const kind of REACHES_CHILD) {
    test(`${kind} at a question stop gives ASK guard-question-stop with no decider field`, async () => {
      const decision = await run(action(kind), stateOf(await holdingReading({ stop_kind: 'question' })), decideAll())
      expect(decision).toMatchObject({ verdict: 'ASK', rule_id: 'guard-question-stop' })
      expect(hasDecider(decision)).toBe(false)
    })

    for (const broken of BROKEN_CONDITIONS) {
      test(`${kind} gives ASK guard-allow-conditions with no decider field when ${broken.name}`, async () => {
        const state = stateOf(await holdingReading(broken.patch, broken.resultPatch), broken.state)
        const decision = await run(action(kind), state, decideAll())
        expect(decision).toMatchObject({ verdict: 'ASK', rule_id: 'guard-allow-conditions' })
        expect(hasDecider(decision)).toBe(false)
      })
    }
  }

  test('with no newest Reading in the state, the guard gives ASK with no decider field', async () => {
    const decision = await run(action('continue'), stateOf(null), decideAll())
    expect(decision).toMatchObject({ verdict: 'ASK', rule_id: 'guard-allow-conditions' })
    expect(hasDecider(decision)).toBe(false)
  })

  test('a guard that gives ASK keeps the action hash of the DECIDE decision', async () => {
    const asked = await run(action('continue', { text: 'x' }), stateOf(await holdingReading({ score_holds: false })), decideAll())
    const decided = await run(action('continue', { text: 'x' }), stateOf(await holdingReading()), decideAll())
    expect(asked.rule_id).toBe('guard-allow-conditions')
    expect(decided.rule_id).toBe('decide-all')
    expect(asked.action_hash).toBe(decided.action_hash)
  })

  test('a DENY rule is not turned into an ASK by a guard', async () => {
    const policy = policyOf(rule('deny-all', 'DENY'), rule('decide-all', 'DECIDE'))
    expect(await run(action('continue'), stateOf(await holdingReading({ stop_kind: 'question' })), policy)).toMatchObject({ verdict: 'DENY', rule_id: 'deny-all' })
  })
})

describe('a DECIDE rule of a policy file', () => {
  const STEER_DECIDE = { id: 'orchestrator-reply-decide', kinds: ['reply'], verdict: 'DECIDE' as const, scope: 'steer' as const, decider: DECIDER }
  const PLAIN_DECIDE = { id: 'reply-decide', kinds: ['reply'], verdict: 'DECIDE' as const, decider: DECIDER }

  /** The stops that the guards turn into ASK, and that needs-human-or-abstain would stop for a continue. */
  const STOPS: { name: string; patch: Reading; resultPatch: Reading }[] = [
    { name: 'needs_human is true', patch: {}, resultPatch: { needs_human: true } },
    { name: 'the Reading abstains', patch: {}, resultPatch: { abstain: { reason: 'no_actionable_stop' } } },
    { name: 'a question stop', patch: { stop_kind: 'question' }, resultPatch: {} },
    { name: 'score_holds is false', patch: { score_holds: false }, resultPatch: {} },
    { name: 'all of them at once', patch: { stop_kind: 'question', score_holds: false }, resultPatch: { needs_human: true, abstain: { reason: 'no_actionable_stop' } } },
  ]

  test('with scope steer, a reply steer of the orchestrator gives ASK with the decider on a stop that every guard accepts', async () => {
    const policy = await fromFile(fileOf(STEER_DECIDE))
    const decision = await run(replySteer(), stateOf(await holdingReading()), policy)
    expect(decision).toMatchObject({ verdict: 'ASK', rule_id: 'orchestrator-reply-decide' })
    expect(decision.decider).toEqual(DECIDER)
  })

  for (const stop of STOPS) {
    test(`with scope steer, the guards do not apply: ASK with the decider when ${stop.name}`, async () => {
      const policy = await fromFile(fileOf(STEER_DECIDE))
      const decision = await run(replySteer(), stateOf(await holdingReading(stop.patch, stop.resultPatch)), policy)
      expect(decision).toMatchObject({ verdict: 'ASK', rule_id: 'orchestrator-reply-decide' })
      expect(decision.decider).toEqual(DECIDER)
    })
  }

  test('with scope steer, the DENY rules of the steer still win with no decider field', async () => {
    const policy = await fromFile(fileOf(STEER_DECIDE))
    const state = stateOf(await holdingReading({ stop_kind: 'question' }, { needs_human: true }))
    for (const [act, rule_id] of [
      [steer({ text: OWN_REPLY, readingHash: 'hash-older' }, 'reply'), 'stale-reading'],
      [steer({ text: OWN_REPLY, readingHash: NEWEST_HASH, childId: 'team-lead-99' }, 'reply'), 'unknown-team-lead'],
    ] as [Action, string][]) {
      const decision = await run(act, state, policy)
      expect(decision, rule_id).toMatchObject({ verdict: 'DENY', rule_id })
      expect(hasDecider(decision), rule_id).toBe(false)
    }
  })

  test('with scope steer, an ASK rule of scope steer wins with no decider field, whichever comes first', async () => {
    const off = { id: 'orchestrator-reply', kinds: ['reply'], verdict: 'ASK' as const, scope: 'steer' as const }
    const state = stateOf(await holdingReading())
    for (const rules of [[off, STEER_DECIDE], [STEER_DECIDE, off]]) {
      const decision = await run(replySteer(), state, await fromFile(fileOf(...rules)))
      expect(decision).toMatchObject({ verdict: 'ASK', rule_id: 'orchestrator-reply' })
      expect(hasDecider(decision)).toBe(false)
    }
  })

  test('with scope steer, a DECIDE rule beats an ALLOW rule of scope steer, whichever comes first', async () => {
    const allow = { id: 'orchestrator-reply', kinds: ['reply'], verdict: 'ALLOW' as const, scope: 'steer' as const }
    const state = stateOf(await holdingReading())
    for (const rules of [[allow, STEER_DECIDE], [STEER_DECIDE, allow]]) {
      const decision = await run(replySteer(), state, await fromFile(fileOf(...rules)))
      expect(decision).toMatchObject({ verdict: 'ASK', rule_id: 'orchestrator-reply-decide' })
      expect(decision.decider).toEqual(DECIDER)
    }
  })

  test('with scope steer, the rule does not apply to a reply of a person or to an action that is not a steer', async () => {
    const policy = await fromFile(fileOf(STEER_DECIDE))
    const state = stateOf(await holdingReading())
    const human: Action = { ...replySteer(), author: 'human' }
    for (const act of [human, plainReply()]) {
      const decision = await run(act, state, policy)
      expect(decision.verdict).toBe('ASK')
      expect(decision.rule_id).not.toBe('orchestrator-reply-decide')
      expect(hasDecider(decision)).toBe(false)
    }
  })

  test('with no scope, the rule applies to an action that is not a steer: ASK with the decider', async () => {
    const policy = await fromFile(fileOf(PLAIN_DECIDE))
    const decision = await run(plainReply(), stateOf(await holdingReading()), policy)
    expect(decision).toMatchObject({ verdict: 'ASK', rule_id: 'reply-decide' })
    expect(decision.decider).toEqual(DECIDER)
  })

  test('with no scope, the rule never applies to a steer', async () => {
    const decision = await run(replySteer(), stateOf(await holdingReading()), await fromFile(fileOf(PLAIN_DECIDE)))
    expect(decision).toMatchObject({ verdict: 'ASK', rule_id: 'no-match' })
    expect(hasDecider(decision)).toBe(false)
  })

  test('with no scope, the guards run first: a question stop and an unproven score give a guard id and no decider field', async () => {
    const policy = await fromFile(fileOf(PLAIN_DECIDE))
    const question = await run(plainReply(), stateOf(await holdingReading({ stop_kind: 'question' })), policy)
    expect(question).toMatchObject({ verdict: 'ASK', rule_id: 'guard-question-stop' })
    const unproven = await run(plainReply(), stateOf(await holdingReading({ score_holds: false })), policy)
    expect(unproven).toMatchObject({ verdict: 'ASK', rule_id: 'guard-allow-conditions' })
    expect([hasDecider(question), hasDecider(unproven)]).toEqual([false, false])
  })

  test('the file that parsePolicyFile loads gives the decider that the file holds, with the default timeout_ms', async () => {
    const { parsePolicyFile } = await policyFileModule()
    expect(typeof parsePolicyFile, 'policy_file.ts exports parsePolicyFile').toBe('function')
    const text = JSON.stringify({ version: 1, rules: [{ id: 'orchestrator-reply-decide', kinds: ['reply'], verdict: 'DECIDE', scope: 'steer', decider: { url: 'https://decider.example/decide', allow_at: 0.8 } }] })
    const decision = await run(replySteer(), stateOf(await holdingReading()), await fromFile(parsePolicyFile(text) as PolicyFile))
    expect(decision).toMatchObject({ verdict: 'ASK', rule_id: 'orchestrator-reply-decide' })
    expect(decision.decider).toEqual({ url: 'https://decider.example/decide', timeout_ms: 800, allow_at: 0.8 })
  })
})

describe('the policy hash covers the decider', () => {
  const hashOf = async (...rules: TestRule[]) => (await run(action('notify'), stateOf(null), policyOf(...rules))).policy_hash
  const withDecider = (patch: Partial<Decider>) => rule('decide', 'DECIDE', { decider: { ...DECIDER, ...patch } })

  test('changes when only the url of the decider changes', async () => {
    expect(await hashOf(withDecider({ url: 'http://127.0.0.1:62611/decide' }))).not.toBe(await hashOf(withDecider({})))
  })

  test.each([
    ['timeout_ms', { timeout_ms: 801 }],
    ['allow_at', { allow_at: 0.95 }],
    ['deny_at', { deny_at: 0.1 }],
    ['auth_env', { auth_env: 'OTHER_KEY' }],
  ])('changes when only %s of the decider changes', async (_name, patch) => {
    expect(await hashOf(withDecider(patch))).not.toBe(await hashOf(withDecider({})))
  })

  test('changes when the decider loses a field that it had', async () => {
    const { deny_at: _deny, ...noDeny } = DECIDER
    expect(await hashOf(rule('decide', 'DECIDE', { decider: noDeny }))).not.toBe(await hashOf(withDecider({})))
  })

  test('is the same for the same decider, whatever the order of its fields', async () => {
    const reordered: Decider = { deny_at: 0.2, allow_at: 0.9, auth_env: 'DECIDER_KEY', timeout_ms: 800, url: DECIDER.url }
    expect(await hashOf(rule('decide', 'DECIDE', { decider: reordered }))).toBe(await hashOf(withDecider({})))
  })

  test('changes when the verdict of the rule goes from DECIDE to ALLOW, with the same id and kinds', async () => {
    expect(await hashOf(rule('decide', 'ALLOW'))).not.toBe(await hashOf(withDecider({})))
  })

  test('changes with the url of a policy that is built from a file', async () => {
    const build = async (url: string) => fromFile(fileOf({ id: 'orchestrator-reply-decide', kinds: ['reply'], verdict: 'DECIDE', scope: 'steer', decider: { ...DECIDER, url } }))
    const hash = async (policy: TestPolicy) => (await run(action('notify'), stateOf(null), policy)).policy_hash
    expect(await hash(await build('http://127.0.0.1:62610/decide'))).not.toBe(await hash(await build('http://127.0.0.1:62611/decide')))
    expect(await hash(await build('http://127.0.0.1:62610/decide'))).toBe(await hash(await build('http://127.0.0.1:62610/decide')))
  })
})

describe('a policy with no decider rule keeps its hash and its decisions', () => {
  // The hash of a policy of rules with no decider: sha256 of [version, [[id, kinds, verdict, scope or null, code of `when` or null]]], with the keys of each object sorted.
  const sortedKeys = (_key: string, value: unknown) =>
    value !== null && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value
  const hashBefore = (policy: TestPolicy) =>
    createHash('sha256')
      .update(JSON.stringify([policy.version, policy.rules.map((r) => [r.id, r.kinds, r.verdict, r.scope ?? null, r.when?.toString() ?? null])], sortedKeys))
      .digest('hex')

  test('a policy of ALLOW, ASK, and DENY rules has the hash of the earlier formula', async () => {
    const policy = policyOf(
      rule('allow-continue', 'ALLOW', { kinds: ['continue'] }),
      rule('ask-reply', 'ASK', { kinds: ['reply'], scope: 'steer' }),
      rule('deny-interrupt', 'DENY', { kinds: ['interrupt'], when: (a) => a.kind === 'interrupt' }),
    )
    expect((await run(action('notify'), stateOf(null), policy)).policy_hash).toBe(hashBefore(policy))
  })

  test('PRIORITY_POLICY has the hash of the earlier formula', async () => {
    const { PRIORITY_POLICY } = await policyModule()
    expect((await run(action('notify'), stateOf(null))).policy_hash).toBe(hashBefore(PRIORITY_POLICY as unknown as TestPolicy))
  })

  test('a decision of a policy with no decider rule has no decider field', async () => {
    const { PRIORITY_POLICY } = await policyModule()
    const state = stateOf(await holdingReading())
    for (const kind of ALL_KINDS) expect(hasDecider(await run(action(kind), state, PRIORITY_POLICY as unknown as TestPolicy)), kind).toBe(false)
  })
})
