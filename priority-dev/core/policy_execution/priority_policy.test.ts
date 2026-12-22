// Slice 13, the rule orchestrator-reply (epic-E6 decision of 2026-12-15, ADR-0054 "The orchestrator answers for the engineer").
//   priority-policy.json holds { id: "orchestrator-reply", kinds: ["reply", "board-post"], verdict: "ALLOW", scope: "steer" }.
//   A file rule with scope "steer" applies only to a steer (a `continue` or `reply` with a childId) that the orchestrator wrote.
//   A file rule with no scope applies only to an action that is not a steer, as before.
//   The two ADR-0053 guards do not turn an ALLOW of a scope-"steer" file rule into ASK. They still apply to every other ALLOW.
//   needs-human-or-abstain applies to `continue` only. unknown-team-lead, stale-reading, and steer-too-long still DENY a reply.
//   A verdict of ASK in the file, or no such rule, sends each reply to the engineer again.
//   policyFromFile(file) builds a Policy from the parsed data of a policy file, so a test (or a host) can give another file.
//   A `continue` step with no text counts as sent when the steer text is the word "continue". stepIds count from 0.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { needModule } from '../test_support/need_module'
import { action, CHILD, holdingReading, NEWEST_HASH, REPLY_TEXT, steer, stateOf, type Action, type Policy, type Reading, type State } from '../test_support/policy_scenes'

type FileRule = { id: string; kinds: string[]; verdict: 'ALLOW' | 'ASK' | 'DENY'; scope?: 'steer' }
type PolicyFile = { version: 1; rules: FileRule[] }
type PolicyFromFile = (file: PolicyFile) => Policy

const POLICY_FILE = join(fileURLToPath(new URL('.', import.meta.url)), 'priority-policy.json')
const ORCHESTRATOR_REPLY = { id: 'orchestrator-reply', kinds: ['reply', 'board-post'], verdict: 'ALLOW', scope: 'steer' }
const OWN_REPLY = 'Take the session store, it is the stated default.'

const evaluateModule = () => needModule('policy_execution/evaluate', () => import('./evaluate'))
const policyModule = () => needModule('policy_execution/priority_policy', () => import('./priority_policy'))
const rulesModule = () => needModule('policy_execution/unpressed_steer_decisions/unpressed_steer_rules', () => import('./unpressed_steer_decisions/unpressed_steer_rules'))

const readFile = (): PolicyFile => JSON.parse(readFileSync(POLICY_FILE, 'utf8'))

/** The policy file with the rule orchestrator-reply changed by `change` (null removes it). */
function fileWith(change: ((rule: FileRule) => FileRule) | null): PolicyFile {
  const file = readFile()
  const others = file.rules.filter((r) => r.id !== 'orchestrator-reply')
  const base = file.rules.find((r) => r.id === 'orchestrator-reply') ?? (ORCHESTRATOR_REPLY as FileRule)
  return { ...file, rules: change === null ? others : [...others, change(base)] }
}

async function policyFromFile(): Promise<PolicyFromFile> {
  const loaded = (await policyModule()) as Record<string, unknown>
  expect(typeof loaded.policyFromFile, 'priority_policy.ts exports policyFromFile(file)').toBe('function')
  return loaded.policyFromFile as PolicyFromFile
}

/** A reply steer of the orchestrator: its own text, for the team lead CHILD, on the newest Reading. */
const reply = (payload: Record<string, unknown> = {}): Action => steer({ text: OWN_REPLY, readingHash: NEWEST_HASH, ...payload }, 'reply')

async function decide(act: Action, state: State, policy?: Policy) {
  const { evaluate } = await evaluateModule()
  return policy === undefined ? evaluate(act, state) : evaluate(act, state, policy)
}

/** The stops on which the orchestrator answers for the engineer: each one breaks a guard or names a person. */
const PERSON_STOPS: { name: string; patch: Reading; resultPatch: Reading }[] = [
  { name: 'needs_human is true', patch: {}, resultPatch: { needs_human: true } },
  { name: 'the Reading abstains', patch: {}, resultPatch: { abstain: { reason: 'no_actionable_stop' } } },
  { name: 'a question stop', patch: { stop_kind: 'question' }, resultPatch: {} },
  { name: 'score_holds is false', patch: { score_holds: false }, resultPatch: {} },
  { name: 'score_holds is absent', patch: { score_holds: undefined }, resultPatch: {} },
  { name: 'all of them at once', patch: { stop_kind: 'question', score_holds: false }, resultPatch: { needs_human: true, abstain: { reason: 'no_actionable_stop' } } },
]

describe('priority-policy.json holds the rule orchestrator-reply', () => {
  test('the file holds the rule as data, with scope steer', () => {
    const found = readFile().rules.find((r) => r.id === 'orchestrator-reply')
    expect(found, 'a rule with the id orchestrator-reply').toEqual(ORCHESTRATOR_REPLY)
  })

  test('PRIORITY_POLICY lists the rule', async () => {
    const { PRIORITY_POLICY } = await policyModule()
    expect(PRIORITY_POLICY.rules.map((r: { id: string }) => r.id)).toContain('orchestrator-reply')
  })
})

describe('policyFromFile builds a Policy from the data of a policy file', () => {
  test('with the data of priority-policy.json, it decides as PRIORITY_POLICY', async () => {
    const build = await policyFromFile()
    const { PRIORITY_POLICY } = await policyModule()
    const built = build(readFile())
    expect(built.version).toBe(1)
    const holding = stateOf(await holdingReading())
    const question = stateOf(await holdingReading({ stop_kind: 'question' }, { needs_human: true }))
    const scenes: [Action, State][] = [
      [reply(), holding],
      [reply(), question],
      [steer(), holding],
      [steer(), question],
      [action('continue'), holding],
      [action('reply', { text: OWN_REPLY }), holding],
      [action('notify'), holding],
    ]
    for (const [act, state] of scenes) {
      const expected = await decide(act, state, PRIORITY_POLICY)
      const got = await decide(act, state, built)
      expect([got.verdict, got.rule_id], `${act.kind} ${JSON.stringify(act.payload)}`).toEqual([expected.verdict, expected.rule_id])
    }
  })
})

describe('a reply steer of the orchestrator passes the gate by orchestrator-reply', () => {
  test('ALLOW on a stop that every guard accepts', async () => {
    expect(await decide(reply(), stateOf(await holdingReading()))).toMatchObject({ verdict: 'ALLOW', rule_id: 'orchestrator-reply' })
  })

  for (const stop of PERSON_STOPS) {
    test(`ALLOW also when ${stop.name}: the guards and needs-human-or-abstain leave it alone`, async () => {
      const state = stateOf(await holdingReading(stop.patch, stop.resultPatch))
      expect(await decide(reply(), state)).toMatchObject({ verdict: 'ALLOW', rule_id: 'orchestrator-reply' })
    })
  }

  test('ALLOW for a reply steer that names no readingHash', async () => {
    const act = steer({ text: OWN_REPLY }, 'reply')
    expect(await decide(act, stateOf(await holdingReading({ stop_kind: 'question' }, { needs_human: true })))).toMatchObject({ verdict: 'ALLOW', rule_id: 'orchestrator-reply' })
  })

  test('the reply steer of a person (author human) does not match the rule', async () => {
    const act: Action = { ...reply(), author: 'human' }
    expect((await decide(act, stateOf(await holdingReading()))).verdict).toBe('ASK')
  })

  test('a reply that is not a steer (no childId) does not match the rule', async () => {
    expect(await decide(action('reply', { text: OWN_REPLY }), stateOf(await holdingReading()))).toMatchObject({ verdict: 'ASK', rule_id: 'no-match' })
  })
})

describe('the DENY rules still win over orchestrator-reply', () => {
  const question = () => holdingReading({ stop_kind: 'question' }, { needs_human: true })

  test('unknown-team-lead', async () => {
    expect(await decide(reply({ childId: 'team-lead-99' }), stateOf(await question()))).toMatchObject({ verdict: 'DENY', rule_id: 'unknown-team-lead' })
    expect(await decide(reply(), stateOf(await question(), { teamLeads: [] }))).toMatchObject({ verdict: 'DENY', rule_id: 'unknown-team-lead' })
  })

  test('stale-reading', async () => {
    expect(await decide(reply({ readingHash: 'hash-older' }), stateOf(await question()))).toMatchObject({ verdict: 'DENY', rule_id: 'stale-reading' })
  })

  test('steer-too-long', async () => {
    const { MAX_STEER_CHARS } = await rulesModule()
    expect(await decide(reply({ text: 'x'.repeat(MAX_STEER_CHARS + 1) }), stateOf(await question()))).toMatchObject({ verdict: 'DENY', rule_id: 'steer-too-long' })
    expect((await decide(reply({ text: 'x'.repeat(MAX_STEER_CHARS) }), stateOf(await question()))).verdict).toBe('ALLOW')
  })
})

describe('needs-human-or-abstain applies to continue only', () => {
  test('the rule lists the kind continue and not reply', async () => {
    const { UNPRESSED_STEER_RULES } = await rulesModule()
    const found = UNPRESSED_STEER_RULES.find((r: { id: string }) => r.id === 'needs-human-or-abstain')
    expect(found?.kinds).toEqual(['continue'])
  })

  test('a continue steer on a stop with needs_human or an abstain is still DENY', async () => {
    expect(await decide(steer(), stateOf(await holdingReading({}, { needs_human: true })))).toMatchObject({ verdict: 'DENY', rule_id: 'needs-human-or-abstain' })
    expect(await decide(steer(), stateOf(await holdingReading({}, { abstain: { reason: 'no_actionable_stop' } })))).toMatchObject({ verdict: 'DENY', rule_id: 'needs-human-or-abstain' })
  })
})

describe('the engineer turns the rule off in the file', () => {
  test('verdict ASK in the file: each reply goes to the engineer, with the rule id orchestrator-reply', async () => {
    const policy = (await policyFromFile())(fileWith((r) => ({ ...r, verdict: 'ASK' })))
    expect(await decide(reply(), stateOf(await holdingReading()), policy)).toMatchObject({ verdict: 'ASK', rule_id: 'orchestrator-reply' })
    const person = stateOf(await holdingReading({ stop_kind: 'question' }, { needs_human: true }))
    expect(await decide(reply(), person, policy)).toMatchObject({ verdict: 'ASK', rule_id: 'orchestrator-reply' })
  })

  test('the rule absent from the file: each reply gives ASK, rule no-match', async () => {
    const policy = (await policyFromFile())(fileWith(null))
    expect(await decide(reply(), stateOf(await holdingReading()), policy)).toMatchObject({ verdict: 'ASK', rule_id: 'no-match' })
  })

  test('a DENY rule still wins over the ASK', async () => {
    const policy = (await policyFromFile())(fileWith((r) => ({ ...r, verdict: 'ASK' })))
    expect(await decide(reply({ readingHash: 'hash-older' }), stateOf(await holdingReading()), policy)).toMatchObject({ verdict: 'DENY', rule_id: 'stale-reading' })
  })
})

describe('the scope of a file rule', () => {
  test('a file rule with no scope never applies to a steer', async () => {
    const file: PolicyFile = { version: 1, rules: [{ id: 'any-reply', kinds: ['reply'], verdict: 'ALLOW' }] }
    const policy = (await policyFromFile())(file)
    expect(await decide(reply(), stateOf(await holdingReading()), policy)).toMatchObject({ verdict: 'ASK', rule_id: 'no-match' })
    expect(await decide(action('reply', { text: OWN_REPLY }), stateOf(await holdingReading()), policy)).toMatchObject({ verdict: 'ALLOW', rule_id: 'any-reply' })
  })

  test('a file rule with scope steer never applies to an action that is not a steer', async () => {
    const file: PolicyFile = { version: 1, rules: [{ id: 'steer-reply', kinds: ['reply'], verdict: 'ALLOW', scope: 'steer' }] }
    const policy = (await policyFromFile())(file)
    expect(await decide(action('reply', { text: OWN_REPLY }), stateOf(await holdingReading()), policy)).toMatchObject({ verdict: 'ASK', rule_id: 'no-match' })
    expect(await decide(reply(), stateOf(await holdingReading()), policy)).toMatchObject({ verdict: 'ALLOW', rule_id: 'steer-reply' })
  })

  test('the guards still apply to an ALLOW of a file rule with no scope', async () => {
    const file: PolicyFile = { version: 1, rules: [{ id: 'any-reply', kinds: ['reply'], verdict: 'ALLOW' }] }
    const policy = (await policyFromFile())(file)
    const question = stateOf(await holdingReading({ stop_kind: 'question' }))
    expect(await decide(action('reply', { text: OWN_REPLY }), question, policy)).toMatchObject({ verdict: 'ASK', rule_id: 'guard-question-stop' })
    const unproven = stateOf(await holdingReading({ score_holds: false }))
    expect(await decide(action('reply', { text: OWN_REPLY }), unproven, policy)).toMatchObject({ verdict: 'ASK', rule_id: 'guard-allow-conditions' })
  })

  test('the guards still apply to the ALLOW of steer-d1-continue in PRIORITY_POLICY', async () => {
    expect(await decide(steer(), stateOf(await holdingReading({ score_holds: false })))).toMatchObject({ verdict: 'ASK', rule_id: 'guard-allow-conditions' })
    expect(await decide(steer(), stateOf(await holdingReading({ stop_kind: 'question' })))).toMatchObject({ verdict: 'ASK', rule_id: 'guard-question-stop' })
  })
})

describe('a continue step with no text', () => {
  const steps = [{ kind: 'reply', text: REPLY_TEXT }, { kind: 'continue' }]

  test('continueStepSent counts it as sent when the text is the word continue', async () => {
    const { continueStepSent } = await rulesModule()
    expect(continueStepSent(steps, 'continue')).toBe(true)
    expect(continueStepSent(steps, 'continue', [1])).toBe(true)
  })

  test('stepIds count from 0: index 0 names the reply step, so the continue is not sent', async () => {
    const { continueStepSent } = await rulesModule()
    expect(continueStepSent(steps, 'continue', [0])).toBe(false)
  })

  test('another text does not send it', async () => {
    const { continueStepSent } = await rulesModule()
    expect(continueStepSent(steps, 'Run the tests again.')).toBe(false)
    expect(continueStepSent(steps, '')).toBe(false)
  })

  test('steer-d1-continue allows the continue steer "continue" for that step', async () => {
    const state = stateOf(await holdingReading({}, { steps }))
    const act = action('continue', { childId: CHILD, text: 'continue', stepIds: [1], readingHash: NEWEST_HASH })
    expect(await decide(act, state)).toMatchObject({ verdict: 'ALLOW', rule_id: 'steer-d1-continue' })
  })
})
