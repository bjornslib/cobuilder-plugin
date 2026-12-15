// Slice 11, the rules of the unpressed steer: the five rules of the fixed list of epic E4, now as rules of the policy.
//   unknown-team-lead         DENY   the child is not in state.teamLeads
//   needs-human-or-abstain    DENY   the newest Reading has needs_human or an abstain
//   stale-reading             DENY   the steer names a readingHash that is not the newest one
//   steer-too-long            DENY   the text is longer than 4000 characters
//   steer-d1-continue         ALLOW  a `continue` steer whose text is a `continue` step of the newest Reading, among the steps that it names
// UNPRESSED_STEER_RULES lists them in that order, in the rule format of the policy. A rule applies to a steer: an action of kind
// `continue` or `reply` whose payload holds a `childId`. The tests run the rules through evaluate, with a policy that holds only them,
// so the two ADR-0053 guards apply on top (an ALLOW still needs score_holds). No match gives ASK, rule `no-match`.
import { describe, expect, test } from 'vitest'
import { needModule } from '../../test_support/need_module'
import { action, CHILD, CONTINUE_TEXT, holdingReading, NEWEST_HASH, REPLY_TEXT, steer, stateOf, type Action, type Policy } from '../../test_support/policy_scenes'

const rulesModule = () => needModule('policy_execution/unpressed_steer_decisions/unpressed_steer_rules', () => import('./unpressed_steer_rules'))
const evaluateModule = () => needModule('policy_execution/evaluate', () => import('../evaluate'))

const LIMIT = 4000
const longText = (length: number) => 'x'.repeat(length)

async function decide(act: Action, state = stateOf(null)) {
  const { UNPRESSED_STEER_RULES } = await rulesModule()
  const { evaluate } = await evaluateModule()
  const policy: Policy = { version: 1, rules: UNPRESSED_STEER_RULES }
  return evaluate(act, state, policy)
}

describe('UNPRESSED_STEER_RULES', () => {
  test('lists the five rules in the order of the fixed list, in the format of the policy', async () => {
    const { UNPRESSED_STEER_RULES } = await rulesModule()
    expect(UNPRESSED_STEER_RULES.map((r: { id: string; verdict: string }) => [r.id, r.verdict])).toEqual([
      ['unknown-team-lead', 'DENY'],
      ['needs-human-or-abstain', 'DENY'],
      ['stale-reading', 'DENY'],
      ['steer-too-long', 'DENY'],
      ['steer-d1-continue', 'ALLOW'],
    ])
    for (const r of UNPRESSED_STEER_RULES) {
      expect(Array.isArray(r.kinds) && r.kinds.includes('continue'), `${r.id} applies to a continue steer`).toBe(true)
      expect(typeof r.when, `${r.id} has code that decides`).toBe('function')
    }
  })

  test('each DENY rule applies to a reply steer too, except needs-human-or-abstain (ADR-0054), and the ALLOW rule only to a continue steer', async () => {
    const { UNPRESSED_STEER_RULES } = await rulesModule()
    for (const r of UNPRESSED_STEER_RULES) {
      expect(r.kinds.includes('reply'), r.id).toBe(r.verdict === 'DENY' && r.id !== 'needs-human-or-abstain')
    }
  })
})

describe('steer-d1-continue: the one ALLOW', () => {
  test('allows a continue steer that sends the continue step unchanged', async () => {
    const reading = await holdingReading()
    expect(await decide(steer(), stateOf(reading))).toMatchObject({ verdict: 'ALLOW', rule_id: 'steer-d1-continue' })
  })

  test('allows it when stepIds names the continue step, and when the call names the newest readingHash', async () => {
    const state = stateOf(await holdingReading())
    expect((await decide(steer({ stepIds: [1] }), state)).verdict).toBe('ALLOW')
    expect((await decide(steer({ readingHash: NEWEST_HASH }), state)).verdict).toBe('ALLOW')
  })

  test('gives ASK when stepIds names only the reply step, though the continue step has the text', async () => {
    expect(await decide(steer({ stepIds: [0] }), stateOf(await holdingReading()))).toMatchObject({ verdict: 'ASK', rule_id: 'no-match' })
  })

  test('gives ASK for an edited text, for the text of a reply step, and for a Reading with no continue step', async () => {
    const state = stateOf(await holdingReading())
    expect(await decide(steer({ text: `${CONTINUE_TEXT} Then push the branch.` }), state)).toMatchObject({ verdict: 'ASK', rule_id: 'no-match' })
    expect(await decide(steer({ text: REPLY_TEXT }), state)).toMatchObject({ verdict: 'ASK', rule_id: 'no-match' })
    const noContinue = stateOf(await holdingReading({}, { steps: [{ kind: 'reply', text: REPLY_TEXT }] }))
    expect(await decide(steer(), noContinue)).toMatchObject({ verdict: 'ASK', rule_id: 'no-match' })
  })

  test('gives ASK for a reply steer, though its text is the continue step', async () => {
    expect(await decide(steer({}, 'reply'), stateOf(await holdingReading()))).toMatchObject({ verdict: 'ASK', rule_id: 'no-match' })
  })

  test('gives ASK for a known team lead with no Reading yet', async () => {
    expect(await decide(steer(), stateOf(null))).toMatchObject({ verdict: 'ASK' })
  })

  test('the ALLOW needs score_holds: the spike exception of rule 5 is over', async () => {
    const unproven = stateOf(await holdingReading({ score_holds: false }))
    expect(await decide(steer(), unproven)).toMatchObject({ verdict: 'ASK', rule_id: 'guard-allow-conditions' })
  })

  test('a question stop gives ASK, though the continue step has the text', async () => {
    const question = stateOf(await holdingReading({ stop_kind: 'question' }))
    expect(await decide(steer(), question)).toMatchObject({ verdict: 'ASK', rule_id: 'guard-question-stop' })
  })
})

describe('the DENY rules', () => {
  test('unknown-team-lead: the child is not in the list of team leads, though it has a Reading in the state', async () => {
    const reading = await holdingReading()
    expect(await decide(steer({ childId: 'team-lead-99' }), stateOf(reading))).toMatchObject({ verdict: 'DENY', rule_id: 'unknown-team-lead' })
    expect(await decide(steer(), stateOf(reading, { teamLeads: [] }))).toMatchObject({ verdict: 'DENY', rule_id: 'unknown-team-lead' })
    expect(await decide(steer({}, 'reply'), stateOf(reading, { teamLeads: [] }))).toMatchObject({ verdict: 'DENY', rule_id: 'unknown-team-lead' })
  })

  test('needs-human-or-abstain: needs_human, or an abstain, in the newest Reading', async () => {
    expect(await decide(steer(), stateOf(await holdingReading({}, { needs_human: true })))).toMatchObject({ verdict: 'DENY', rule_id: 'needs-human-or-abstain' })
    expect(await decide(steer(), stateOf(await holdingReading({}, { abstain: { reason: 'no_actionable_stop' } })))).toMatchObject({ verdict: 'DENY', rule_id: 'needs-human-or-abstain' })
    // Since the decision of 2026-12-15 (ADR-0054), the rule leaves a reply steer alone: the file rule orchestrator-reply decides it, so these rules alone give no match.
    expect(await decide(steer({}, 'reply'), stateOf(await holdingReading({}, { needs_human: true })))).toMatchObject({ verdict: 'ASK', rule_id: 'no-match' })
  })

  test('needs-human-or-abstain: a guard does not make it an ASK, so it is DENY with an unproven score too', async () => {
    const state = stateOf(await holdingReading({ score_holds: false }, { needs_human: true }))
    expect(await decide(steer(), state)).toMatchObject({ verdict: 'DENY', rule_id: 'needs-human-or-abstain' })
  })

  test('stale-reading: the steer names a readingHash that is not the newest one', async () => {
    const state = stateOf(await holdingReading())
    expect(await decide(steer({ readingHash: 'hash-older' }), state)).toMatchObject({ verdict: 'DENY', rule_id: 'stale-reading' })
    expect(await decide(steer({ readingHash: 'hash-older' }, 'reply'), state)).toMatchObject({ verdict: 'DENY', rule_id: 'stale-reading' })
  })

  test('steer-too-long: 4001 characters give DENY, and exactly 4000 give no DENY', async () => {
    const state = stateOf(await holdingReading())
    expect(await decide(steer({ text: longText(LIMIT + 1) }, 'reply'), state)).toMatchObject({ verdict: 'DENY', rule_id: 'steer-too-long' })
    expect(await decide(steer({ text: longText(LIMIT) }, 'reply'), state)).toMatchObject({ verdict: 'ASK', rule_id: 'no-match' })
  })

  test('a DENY beats the ALLOW: a continue step of 4001 characters is denied', async () => {
    const text = longText(LIMIT + 1)
    const state = stateOf(await holdingReading({}, { steps: [{ kind: 'continue', text }] }))
    expect(await decide(steer({ text }), state)).toMatchObject({ verdict: 'DENY', rule_id: 'steer-too-long' })
  })

  test('the first DENY of the list names the decision', async () => {
    const needsHuman = stateOf(await holdingReading({}, { needs_human: true }), { teamLeads: [CHILD] })
    const everyDeny = (childId: string) => steer({ childId, text: longText(LIMIT + 1), readingHash: 'hash-older' })
    expect((await decide(everyDeny('team-lead-99'), needsHuman)).rule_id).toBe('unknown-team-lead')
    expect((await decide(everyDeny(CHILD), needsHuman)).rule_id).toBe('needs-human-or-abstain')
    expect((await decide(everyDeny(CHILD), stateOf(await holdingReading()))).rule_id).toBe('stale-reading')
  })
})

describe('the rules apply to a steer only', () => {
  test('an action with no childId is not denied for an unknown team lead, though the list of team leads is empty', async () => {
    const state = stateOf(await holdingReading(), { teamLeads: [] })
    for (const kind of ['continue', 'reply', 'notify']) {
      expect((await decide(action(kind), state)).verdict, kind).not.toBe('DENY')
    }
  })

  test('an action of another kind with a childId is not decided by these rules', async () => {
    const state = stateOf(await holdingReading(), { teamLeads: [] })
    expect(await decide(action('interrupt', { childId: CHILD }), state)).toMatchObject({ verdict: 'ASK', rule_id: 'no-match' })
  })
})
