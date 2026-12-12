// Slice 11, evaluate: the ADR-0053 tables over the golden readings.
//   evaluate(action, state, policy?) -> { verdict, rule_id, policy_hash, action_hash, state_digest }
//   The rules are data in priority-policy.json, with the starting verdicts of schemas.md section 4.
//   The first matching DENY wins, then the first ASK, then the first ALLOW. No match gives ASK, rule `no-match`.
//   A rule that throws gives DENY with its rule id.
//   Two guards apply to an action that reaches the child. A question stop gives ASK (rule `guard-question-stop`).
//   An ALLOW needs score_holds true, the newest Reading, no needs_human, and no abstain (rule `guard-allow-conditions`).
//   An action that reaches only the person keeps its verdict. A guard never turns a DENY into an ASK.
//   The action hash covers the kind and the payload, and never the author.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { goldenFiles } from '../test_support/golden_files'
import { needModule } from '../test_support/need_module'
import {
  action,
  ALL_KINDS,
  BROKEN_CONDITIONS,
  holdingReading,
  PERSON_ONLY,
  REACHES_CHILD,
  START_VERDICT,
  stateOf,
  type Action,
  type Policy,
  type Rule,
  type State,
} from '../test_support/policy_scenes'

const evaluateModule = () => needModule('policy_execution/evaluate', () => import('./evaluate'))
const policyModule = () => needModule('policy_execution/priority_policy', () => import('./priority_policy'))
const POLICY_FILE = join(fileURLToPath(new URL('.', import.meta.url)), 'priority-policy.json')
const SHA256 = /^[0-9a-f]{64}$/

const rule = (id: string, kinds: readonly string[], verdict: Rule['verdict'], when?: Rule['when']): Rule => ({ id, kinds: [...kinds], verdict, ...(when ? { when } : {}) })
const policyOf = (...rules: Rule[]): Policy => ({ version: 1, rules })
const everything = (id: string, verdict: Rule['verdict']): Rule => rule(id, ALL_KINDS, verdict)

// The oracle of the golden tables: the second ADR-0053 guard, read from the Reading.
function holds(reading: Record<string, any>, newest = true): boolean {
  return newest && reading.stop_kind !== 'question' && reading.score_holds === true && reading.result?.needs_human !== true && !reading.result?.abstain
}

describe('priority-policy.json holds the rules as data', () => {
  test('the file exists, has version 1, and lists rules with an id, kinds, and a verdict', () => {
    expect(existsSync(POLICY_FILE), 'core/policy_execution/priority-policy.json exists').toBe(true)
    const file = JSON.parse(readFileSync(POLICY_FILE, 'utf8'))
    expect(file.version).toBe(1)
    expect(Array.isArray(file.rules) && file.rules.length > 0, 'rules is a non-empty list').toBe(true)
    for (const r of file.rules) {
      expect(typeof r.id, 'id').toBe('string')
      expect(['ALLOW', 'ASK', 'DENY'], r.id).toContain(r.verdict)
      expect(r.kinds.length > 0 && r.kinds.every((k: string) => (ALL_KINDS as readonly string[]).includes(k)), `${r.id}: kinds are action kinds`).toBe(true)
    }
    expect(new Set(file.rules.map((r: { id: string }) => r.id)).size, 'the rule ids are unique').toBe(file.rules.length)
  })

  test('the file gives a rule to each action kind whose starting verdict is not ASK', async () => {
    // A kind whose starting verdict is ASK may have no rule: no match gives ASK (rule `no-match`), and the steer gate tests of slice 9 pin that id for a reply steer.
    const file = JSON.parse(readFileSync(POLICY_FILE, 'utf8'))
    const covered = new Set(file.rules.flatMap((r: { kinds: string[] }) => r.kinds))
    const needed = ['continue', 'approve_permission', 'deny_permission', 'pick_option', ...PERSON_ONLY]
    for (const kind of needed) expect(covered.has(kind), `a rule for ${kind}`).toBe(true)
  })

  test('priority_policy.ts gives the policy: the rules of the file, and the five rules of the unpressed steer', async () => {
    const { PRIORITY_POLICY } = await policyModule()
    const { UNPRESSED_STEER_RULES } = await needModule('unpressed_steer_rules', () => import('./unpressed_steer_decisions/unpressed_steer_rules'))
    const file = JSON.parse(readFileSync(POLICY_FILE, 'utf8'))
    expect(PRIORITY_POLICY.version).toBe(1)
    const ids = PRIORITY_POLICY.rules.map((r: Rule) => r.id)
    for (const r of file.rules) expect(ids, `${r.id} of the file`).toContain(r.id)
    for (const r of UNPRESSED_STEER_RULES) expect(ids, `${r.id} of the steer rules`).toContain(r.id)
  })

  test('evaluate with no policy uses PRIORITY_POLICY', async () => {
    const { evaluate } = await evaluateModule()
    const { PRIORITY_POLICY } = await policyModule()
    const state = stateOf(await holdingReading())
    for (const kind of ['continue', 'reply', 'notify']) {
      expect(evaluate(action(kind), state)).toEqual(evaluate(action(kind), state, PRIORITY_POLICY))
    }
  })

  test('the file alone is a policy that evaluate accepts, and it gives the same verdict and rule as the default for an action with no steer payload', async () => {
    const { evaluate } = await evaluateModule()
    const file = JSON.parse(readFileSync(POLICY_FILE, 'utf8'))
    const state = stateOf(await holdingReading())
    for (const kind of Object.keys(START_VERDICT)) {
      const fromFile = evaluate(action(kind), state, file)
      const byDefault = evaluate(action(kind), state)
      expect([kind, fromFile.verdict, fromFile.rule_id]).toEqual([kind, byDefault.verdict, byDefault.rule_id])
    }
  })
})

describe('the Decision', () => {
  test('holds the verdict, the rule id, and three hashes, and nothing else', async () => {
    const { evaluate } = await evaluateModule()
    const decision = evaluate(action('continue'), stateOf(await holdingReading()))
    expect(Object.keys(decision).sort()).toEqual(['action_hash', 'policy_hash', 'rule_id', 'state_digest', 'verdict'])
    expect(['ALLOW', 'ASK', 'DENY']).toContain(decision.verdict)
    expect(typeof decision.rule_id === 'string' && decision.rule_id.length > 0).toBe(true)
    expect(decision.policy_hash).toMatch(SHA256)
    expect(decision.action_hash).toMatch(SHA256)
    expect(typeof decision.state_digest === 'string' && decision.state_digest.length > 0).toBe(true)
  })

  test('the same input twice gives the same action_hash, policy_hash, and state_digest', async () => {
    const { evaluate } = await evaluateModule()
    const state = stateOf(await holdingReading())
    const first = evaluate(action('reply', { text: 'Go on.' }), state)
    const second = evaluate(action('reply', { text: 'Go on.' }), structuredClone(state))
    expect(second).toEqual(first)
  })

  test('does not change the action or the state that it reads', async () => {
    const { evaluate } = await evaluateModule()
    const state = stateOf(await holdingReading({ score_holds: false }))
    const act = action('continue', { text: 'x' })
    const before = structuredClone({ state, act })
    evaluate(act, state)
    expect({ state, act }).toEqual(before)
  })

  test('the action hash covers the kind and the payload', async () => {
    const { evaluate } = await evaluateModule()
    const state = stateOf(await holdingReading())
    const hash = (a: Action) => evaluate(a, state).action_hash
    const base = hash(action('reply', { text: 'one' }))
    expect(hash(action('reply', { text: 'two' })), 'another payload').not.toBe(base)
    expect(hash(action('continue', { text: 'one' })), 'another kind').not.toBe(base)
    expect(hash(action('reply', { text: 'one', extra: 1 })), 'an added payload field').not.toBe(base)
  })

  test('the action hash leaves out the author, so a human and an orchestrator approval of one prompt share it', async () => {
    const { evaluate } = await evaluateModule()
    const state = stateOf(await holdingReading())
    const byOrchestrator = evaluate(action('approve_gate', { gate: 'design', notes: '' }, 'orchestrator'), state)
    const byHuman = evaluate(action('approve_gate', { gate: 'design', notes: '' }, 'human'), state)
    expect(byHuman.action_hash).toBe(byOrchestrator.action_hash)
  })

  test('the action hash leaves out the verdict, so a guard that turns ALLOW into ASK keeps it', async () => {
    const { evaluate } = await evaluateModule()
    const allowed = evaluate(action('continue', { text: 'x' }), stateOf(await holdingReading()))
    const asked = evaluate(action('continue', { text: 'x' }), stateOf(await holdingReading({ score_holds: false })))
    expect([allowed.verdict, asked.verdict]).toEqual(['ALLOW', 'ASK'])
    expect(asked.action_hash).toBe(allowed.action_hash)
  })

  test('the state digest changes when the newest Reading changes, and when there is none', async () => {
    const { evaluate } = await evaluateModule()
    const digest = (state: State) => evaluate(action('notify'), state).state_digest
    const reading = await holdingReading()
    const base = digest(stateOf(reading))
    expect(digest(stateOf(reading, { newest: { reading, readingHash: 'hash-other' }, readingHash: 'hash-other' })), 'another newest Reading').not.toBe(base)
    expect(digest(stateOf(null)), 'no newest Reading').not.toBe(base)
  })

  test('the policy hash does not depend on the action or the state', async () => {
    const { evaluate } = await evaluateModule()
    const goldens = await goldenFiles()
    const hashes = new Set<string>()
    for (const g of goldens) for (const kind of ['continue', 'notify']) hashes.add(evaluate(action(kind), stateOf(g.reading)).policy_hash)
    expect(hashes.size).toBe(1)
  })
})

describe('the policy hash covers the file and the rule code', () => {
  test('changes when one verdict of the file changes', async () => {
    const { evaluate } = await evaluateModule()
    const file = JSON.parse(readFileSync(POLICY_FILE, 'utf8')) as Policy
    const changed = structuredClone(file)
    const target = changed.rules.find((r) => r.kinds.includes('notify')) as Rule
    target.verdict = target.verdict === 'DENY' ? 'ALLOW' : 'DENY'
    const state = stateOf(null)
    expect(evaluate(action('snooze'), state, changed).policy_hash).not.toBe(evaluate(action('snooze'), state, file).policy_hash)
  })

  test('changes when a rule is added or removed, and when a rule id changes', async () => {
    const { evaluate } = await evaluateModule()
    const state = stateOf(null)
    const hash = (policy: Policy) => evaluate(action('notify'), state, policy).policy_hash
    const base = hash(policyOf(rule('a', ['notify'], 'ALLOW')))
    expect(hash(policyOf(rule('a', ['notify'], 'ALLOW'), rule('b', ['snooze'], 'ALLOW'))), 'a rule added').not.toBe(base)
    expect(hash(policyOf(rule('renamed', ['notify'], 'ALLOW'))), 'a rule id changed').not.toBe(base)
    expect(hash(policyOf()), 'no rules').not.toBe(base)
  })

  test('changes when the code of a rule changes, with the data unchanged', async () => {
    const { evaluate } = await evaluateModule()
    const state = stateOf(null)
    const hash = (when: Rule['when']) => evaluate(action('notify'), state, policyOf(rule('a', ['notify'], 'ALLOW', when))).policy_hash
    // Both rules match a notify action, so only the code differs.
    const one = hash((a) => a.kind === 'notify')
    const two = hash((a) => a.kind !== 'snooze')
    expect(two).not.toBe(one)
    expect(hash((a) => a.kind === 'notify'), 'the same code gives the same hash').toBe(one)
  })
})

describe('the first DENY wins, then ASK, then ALLOW', () => {
  test('a DENY beats an ALLOW, whichever comes first in the list', async () => {
    const { evaluate } = await evaluateModule()
    const state = stateOf(await holdingReading())
    for (const rules of [[everything('allow', 'ALLOW'), everything('deny', 'DENY')], [everything('deny', 'DENY'), everything('allow', 'ALLOW')]]) {
      expect(evaluate(action('continue'), state, policyOf(...rules))).toMatchObject({ verdict: 'DENY', rule_id: 'deny' })
    }
  })

  test('a DENY beats an ASK, and an ASK beats an ALLOW', async () => {
    const { evaluate } = await evaluateModule()
    const state = stateOf(await holdingReading())
    expect(evaluate(action('continue'), state, policyOf(everything('ask', 'ASK'), everything('deny', 'DENY')))).toMatchObject({ verdict: 'DENY', rule_id: 'deny' })
    expect(evaluate(action('continue'), state, policyOf(everything('allow', 'ALLOW'), everything('ask', 'ASK')))).toMatchObject({ verdict: 'ASK', rule_id: 'ask' })
  })

  test('among rules of one verdict, the first in the list names the decision', async () => {
    const { evaluate } = await evaluateModule()
    const state = stateOf(await holdingReading())
    expect(evaluate(action('continue'), state, policyOf(everything('deny-1', 'DENY'), everything('deny-2', 'DENY'))).rule_id).toBe('deny-1')
    expect(evaluate(action('continue'), state, policyOf(everything('ask-1', 'ASK'), everything('ask-2', 'ASK'))).rule_id).toBe('ask-1')
    expect(evaluate(action('continue'), state, policyOf(everything('allow-1', 'ALLOW'), everything('allow-2', 'ALLOW'))).rule_id).toBe('allow-1')
  })

  test('a rule applies only to its kinds', async () => {
    const { evaluate } = await evaluateModule()
    const state = stateOf(await holdingReading())
    const policy = policyOf(rule('deny-reply', ['reply'], 'DENY'), rule('allow-continue', ['continue'], 'ALLOW'))
    expect(evaluate(action('reply'), state, policy)).toMatchObject({ verdict: 'DENY', rule_id: 'deny-reply' })
    expect(evaluate(action('continue'), state, policy)).toMatchObject({ verdict: 'ALLOW', rule_id: 'allow-continue' })
  })

  test('a rule with a `when` applies only when it returns true, and it gets the action and the state', async () => {
    const { evaluate } = await evaluateModule()
    const state = stateOf(await holdingReading())
    const seen: unknown[][] = []
    const policy = policyOf(
      rule('deny-bad-text', ['reply'], 'DENY', (a, s) => {
        seen.push([a, s])
        return a.payload.text === 'bad'
      }),
      everything('allow', 'ALLOW'),
    )
    expect(evaluate(action('reply', { text: 'good' }), state, policy).verdict).toBe('ALLOW')
    expect(evaluate(action('reply', { text: 'bad' }), state, policy)).toMatchObject({ verdict: 'DENY', rule_id: 'deny-bad-text' })
    expect(seen[0]).toEqual([action('reply', { text: 'good' }), state])
  })

  test('no matching rule gives ASK with the rule id no-match', async () => {
    const { evaluate } = await evaluateModule()
    const state = stateOf(await holdingReading())
    expect(evaluate(action('continue'), state, policyOf(rule('other', ['reply'], 'ALLOW')))).toMatchObject({ verdict: 'ASK', rule_id: 'no-match' })
    expect(evaluate(action('continue'), state, policyOf())).toMatchObject({ verdict: 'ASK', rule_id: 'no-match' })
    expect(evaluate(action('continue'), state, policyOf(rule('never', ['continue'], 'ALLOW', () => false)))).toMatchObject({ verdict: 'ASK', rule_id: 'no-match' })
  })
})

describe('a rule that throws gives DENY with its rule id', () => {
  const boom = () => {
    throw new Error('boom')
  }

  test('even when an ALLOW rule matches, and whichever comes first', async () => {
    const { evaluate } = await evaluateModule()
    const state = stateOf(await holdingReading())
    for (const rules of [[everything('allow', 'ALLOW'), rule('boom', ['continue'], 'ALLOW', boom)], [rule('boom', ['continue'], 'ALLOW', boom), everything('allow', 'ALLOW')]]) {
      expect(evaluate(action('continue'), state, policyOf(...rules))).toMatchObject({ verdict: 'DENY', rule_id: 'boom' })
    }
  })

  test('a throwing ASK rule or DENY rule also gives DENY with its own id', async () => {
    const { evaluate } = await evaluateModule()
    const state = stateOf(await holdingReading())
    expect(evaluate(action('continue'), state, policyOf(rule('boom-ask', ['continue'], 'ASK', boom)))).toMatchObject({ verdict: 'DENY', rule_id: 'boom-ask' })
    expect(evaluate(action('continue'), state, policyOf(rule('boom-deny', ['continue'], 'DENY', boom)))).toMatchObject({ verdict: 'DENY', rule_id: 'boom-deny' })
  })

  test('the guards do not turn that DENY into an ASK', async () => {
    const { evaluate } = await evaluateModule()
    const state = stateOf(await holdingReading({ score_holds: false }))
    expect(evaluate(action('continue'), state, policyOf(rule('boom', ['continue'], 'ALLOW', boom)))).toMatchObject({ verdict: 'DENY', rule_id: 'boom' })
  })

  test('a throwing rule for another kind is not run', async () => {
    const { evaluate } = await evaluateModule()
    const state = stateOf(await holdingReading())
    const policy = policyOf(rule('boom', ['interrupt'], 'ALLOW', boom), rule('allow', ['continue'], 'ALLOW'))
    expect(evaluate(action('continue'), state, policy)).toMatchObject({ verdict: 'ALLOW', rule_id: 'allow' })
  })
})

describe('the starting verdicts of schemas.md section 4, with a Reading that every guard accepts', () => {
  for (const [kind, verdict] of Object.entries(START_VERDICT)) {
    test(`${kind} gives ${verdict}`, async () => {
      const { evaluate } = await evaluateModule()
      const decision = evaluate(action(kind), stateOf(await holdingReading()))
      expect(decision.verdict).toBe(verdict)
    })
  }

  test('a reply that carries text still gives ASK', async () => {
    const { evaluate } = await evaluateModule()
    expect(evaluate(action('reply', { text: 'Run the migration first.' }), stateOf(await holdingReading())).verdict).toBe('ASK')
  })
})

describe('guard 1: an answer to a question stop gives ASK', () => {
  test('with every other condition met, a continue gives ASK with the rule guard-question-stop', async () => {
    const { evaluate } = await evaluateModule()
    const state = stateOf(await holdingReading({ stop_kind: 'question' }))
    expect(evaluate(action('continue'), state)).toMatchObject({ verdict: 'ASK', rule_id: 'guard-question-stop' })
  })

  for (const kind of REACHES_CHILD) {
    test(`${kind}, made ALLOW by the policy, gives ASK at a question stop`, async () => {
      const { evaluate } = await evaluateModule()
      const state = stateOf(await holdingReading({ stop_kind: 'question' }))
      expect(evaluate(action(kind), state, policyOf(everything('allow-all', 'ALLOW'))).verdict).toBe('ASK')
    })
  }

  test('the same continue gives ALLOW at a turn end', async () => {
    const { evaluate } = await evaluateModule()
    expect(evaluate(action('continue'), stateOf(await holdingReading({ stop_kind: 'turn_end' }))).verdict).toBe('ALLOW')
  })
})

describe('guard 2: an ALLOW needs score_holds, the newest Reading, no needs_human, and no abstain', () => {
  test('a Reading that meets every condition gives ALLOW, and the rule is not a guard', async () => {
    const { evaluate } = await evaluateModule()
    const decision = evaluate(action('continue'), stateOf(await holdingReading()))
    expect(decision.verdict).toBe('ALLOW')
    expect(decision.rule_id).not.toMatch(/^guard-/)
  })

  for (const broken of BROKEN_CONDITIONS) {
    test(`gives ASK with the rule guard-allow-conditions when ${broken.name}`, async () => {
      const { evaluate } = await evaluateModule()
      const state = stateOf(await holdingReading(broken.patch, broken.resultPatch), broken.state)
      expect(evaluate(action('continue'), state)).toMatchObject({ verdict: 'ASK', rule_id: 'guard-allow-conditions' })
    })
  }

  test('gives ASK when the state holds no newest Reading', async () => {
    const { evaluate } = await evaluateModule()
    expect(evaluate(action('continue'), stateOf(null))).toMatchObject({ verdict: 'ASK', rule_id: 'guard-allow-conditions' })
  })

  for (const kind of REACHES_CHILD) {
    for (const broken of BROKEN_CONDITIONS) {
      test(`${kind}, made ALLOW by the policy, never gives ALLOW when ${broken.name}`, async () => {
        const { evaluate } = await evaluateModule()
        const state = stateOf(await holdingReading(broken.patch, broken.resultPatch), broken.state)
        expect(evaluate(action(kind), state, policyOf(everything('allow-all', 'ALLOW'))).verdict).toBe('ASK')
      })
    }
  }

  test('a rule that already says ASK keeps its own rule id when every guard condition is met', async () => {
    const { evaluate } = await evaluateModule()
    const state = stateOf(await holdingReading())
    expect(evaluate(action('continue'), state, policyOf(everything('ask-all', 'ASK')))).toMatchObject({ verdict: 'ASK', rule_id: 'ask-all' })
  })
})

describe('an action that reaches only the person keeps its verdict', () => {
  const policies: [string, Rule['verdict']][] = [['ALLOW', 'ALLOW'], ['ASK', 'ASK'], ['DENY', 'DENY']]

  for (const kind of PERSON_ONLY) {
    test(`${kind} keeps the verdict of its rule with no newest Reading, a question stop, an unproven score, needs_human, and an abstain`, async () => {
      const { evaluate } = await evaluateModule()
      const states = [
        stateOf(null),
        stateOf(await holdingReading({ stop_kind: 'question' })),
        ...(await Promise.all(BROKEN_CONDITIONS.map(async (b) => stateOf(await holdingReading(b.patch, b.resultPatch), b.state)))),
      ]
      for (const [name, verdict] of policies) {
        for (const state of states) {
          expect(evaluate(action(kind), state, policyOf(everything(`rule-${name}`, verdict)))).toMatchObject({ verdict, rule_id: `rule-${name}` })
        }
      }
    })
  }
})

describe('a guard never turns a DENY into an ASK', () => {
  for (const kind of REACHES_CHILD) {
    test(`${kind}, denied by the policy, stays DENY at a question stop and under each broken condition`, async () => {
      const { evaluate } = await evaluateModule()
      const states = [
        stateOf(await holdingReading({ stop_kind: 'question' })),
        stateOf(null),
        ...(await Promise.all(BROKEN_CONDITIONS.map(async (b) => stateOf(await holdingReading(b.patch, b.resultPatch), b.state)))),
      ]
      for (const state of states) {
        expect(evaluate(action(kind), state, policyOf(everything('deny-all', 'DENY')))).toMatchObject({ verdict: 'DENY', rule_id: 'deny-all' })
      }
    })
  }
})

describe('the tables over every golden reading, with the default policy', () => {
  test('the golden readings cover a Reading that holds, and several that do not', async () => {
    const goldens = await goldenFiles()
    expect(goldens.filter((g) => holds(g.reading)).map((g) => g.name)).toEqual(['notify-only'])
    expect(goldens.length).toBeGreaterThanOrEqual(7)
  })

  test('each kind with a fixed starting verdict gives the verdict that the starting table and the guards predict, for each golden reading', async () => {
    const { evaluate } = await evaluateModule()
    const goldens = await goldenFiles()
    const got: string[] = []
    const want: string[] = []
    for (const g of goldens) {
      const state = stateOf(g.reading)
      for (const [kind, start] of Object.entries(START_VERDICT)) {
        const reaches = (REACHES_CHILD as readonly string[]).includes(kind)
        const verdict = start === 'ALLOW' && reaches && !holds(g.reading) ? 'ASK' : start
        got.push(`${g.name}/${kind}=${evaluate(action(kind), state).verdict}`)
        want.push(`${g.name}/${kind}=${verdict}`)
      }
    }
    expect(got).toEqual(want)
  })

  test('approve_permission and pick_option never give ALLOW for a golden reading that fails a guard, and never DENY with no payload', async () => {
    const { evaluate } = await evaluateModule()
    for (const g of await goldenFiles()) {
      for (const kind of ['approve_permission', 'pick_option']) {
        const decision = evaluate(action(kind), stateOf(g.reading))
        if (!holds(g.reading)) expect(decision.verdict, `${g.name}/${kind}`).not.toBe('ALLOW')
        expect(decision.verdict, `${g.name}/${kind}`).not.toBe('DENY')
      }
    }
  })

  test('a golden reading that is not the newest never gives ALLOW for an action that reaches the child', async () => {
    const { evaluate } = await evaluateModule()
    for (const g of await goldenFiles()) {
      const state = stateOf(g.reading, { readingHash: 'hash-older' })
      for (const kind of REACHES_CHILD) expect(evaluate(action(kind), state).verdict, `${g.name}/${kind}`).not.toBe('ALLOW')
    }
  })

  test('the actions that reach only the person give ALLOW for every golden reading, including the unproven, the abstain, the failed, and the question stop', async () => {
    const { evaluate } = await evaluateModule()
    for (const g of await goldenFiles()) {
      for (const kind of PERSON_ONLY) expect(evaluate(action(kind), stateOf(g.reading)).verdict, `${g.name}/${kind}`).toBe('ALLOW')
    }
  })

  test('the single golden reading that holds gives ALLOW for a continue, and the unproven Pi reading gives ASK', async () => {
    const { evaluate } = await evaluateModule()
    const by = Object.fromEntries((await goldenFiles()).map((g) => [g.name, g.reading]))
    expect(evaluate(action('continue'), stateOf(by['notify-only'])).verdict).toBe('ALLOW')
    expect(evaluate(action('continue'), stateOf(by['score-unproven'])).verdict).toBe('ASK')
    expect(evaluate(action('continue'), stateOf(by['question-stop'])).verdict).toBe('ASK')
    expect(evaluate(action('continue'), stateOf(by['abstain'])).verdict).toBe('ASK')
    expect(evaluate(action('continue'), stateOf(by['turn-end'])).verdict).toBe('ASK')
  })
})
