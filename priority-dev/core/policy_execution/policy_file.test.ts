// policy-deciders slice 3, a rule asks a decider: the policy file with a decider rule.
//   policy_file.ts exports parsePolicyFile(text) and PolicyFileError(ruleId, reason). The text is the content of a policy file.
//   A file rule may have the verdict DECIDE. A DECIDE rule needs a `decider` (contracts.md, "A file rule with a decider"):
//     url        an http or https URL
//     timeout_ms 1 to 10000, default 800
//     allow_at   above 0 and at most 1
//     deny_at    optional, below allow_at
//     auth_env   optional, the name of an env var, [A-Z_][A-Z0-9_]*
//   A decider on an ALLOW or DENY rule is invalid. A decider on an ASK rule loads unused: the answer switch keeps it there when it is off. A file with an invalid rule does not load: parsePolicyFile throws a PolicyFileError
//   that names the rule id. A file with no DECIDE rule loads as before.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'vitest'
import { needModule } from '../test_support/need_module'

type Failure = { ruleId: string; reason: string; message: string }

const POLICY_FILE = join(fileURLToPath(new URL('.', import.meta.url)), 'priority-policy.json')
const DECIDER = { url: 'http://127.0.0.1:62610/decide', timeout_ms: 800, auth_env: 'DECIDER_KEY', allow_at: 0.9, deny_at: 0.2 }
const DECIDE_RULE = { id: 'orchestrator-reply-decide', kinds: ['reply'], verdict: 'DECIDE', scope: 'steer', decider: DECIDER }

const policyFileModule = () => needModule('policy_execution/policy_file', () => import('./policy_file'))
const textOf = (...rules: Record<string, unknown>[]) => JSON.stringify({ version: 1, rules })
/** A DECIDE rule with the decider changed by `patch`. A key set to undefined leaves the decider. */
const decideWith = (patch: Record<string, unknown>) => ({ ...DECIDE_RULE, decider: { ...DECIDER, ...patch } })

async function loads(text: string) {
  const { parsePolicyFile } = await policyFileModule()
  expect(typeof parsePolicyFile, 'policy_file.ts exports parsePolicyFile').toBe('function')
  return parsePolicyFile(text)
}

/** The PolicyFileError that parsePolicyFile throws for `text`. */
async function failure(text: string): Promise<Failure> {
  const { parsePolicyFile, PolicyFileError } = await policyFileModule()
  expect(typeof parsePolicyFile, 'policy_file.ts exports parsePolicyFile').toBe('function')
  expect(typeof PolicyFileError, 'policy_file.ts exports PolicyFileError').toBe('function')
  let caught: unknown = null
  try {
    parsePolicyFile(text)
  } catch (error) {
    caught = error
  }
  expect(caught, 'parsePolicyFile throws for this file').not.toBeNull()
  expect(caught, 'it throws a PolicyFileError').toBeInstanceOf(PolicyFileError)
  return caught as Failure
}

describe('a DECIDE rule with a valid decider loads', () => {
  test('the rule of contracts.md loads with every field', async () => {
    expect(await loads(textOf(DECIDE_RULE))).toEqual({ version: 1, rules: [DECIDE_RULE] })
  })

  test('a decider with only the url and allow_at loads, and timeout_ms is 800', async () => {
    const rule = { id: 'minimal', kinds: ['reply'], verdict: 'DECIDE', decider: { url: 'https://decider.example/decide', allow_at: 1 } }
    expect(await loads(textOf(rule))).toEqual({ version: 1, rules: [{ ...rule, decider: { ...rule.decider, timeout_ms: 800 } }] })
  })

  test.each([
    ['timeout_ms 1', { timeout_ms: 1 }],
    ['timeout_ms 10000', { timeout_ms: 10000 }],
    ['allow_at 1', { allow_at: 1, deny_at: 0.5 }],
    ['a small allow_at', { allow_at: 0.05, deny_at: undefined }],
    ['no deny_at and no auth_env', { deny_at: undefined, auth_env: undefined }],
    ['an auth_env that starts with an underscore', { auth_env: '_KEY_1' }],
    ['an https URL with a path and a query', { url: 'https://decider.example:8443/v1/decide?model=fast' }],
  ])('a decider with %s loads', async (_name, patch) => {
    const rule = decideWith(patch)
    const file = await loads(textOf(rule))
    expect(file.rules).toHaveLength(1)
    expect(file.rules[0]).toMatchObject({ id: rule.id, verdict: 'DECIDE' })
    expect(file.rules[0].decider).toMatchObject(JSON.parse(JSON.stringify(rule.decider)))
  })

  test('a DECIDE rule loads beside rules of the other verdicts, in the order of the file', async () => {
    const rules = [
      { id: 'allow-continue', kinds: ['continue'], verdict: 'ALLOW' },
      DECIDE_RULE,
      { id: 'ask-pick', kinds: ['pick_option'], verdict: 'ASK' },
      { id: 'deny-interrupt', kinds: ['interrupt'], verdict: 'DENY' },
    ]
    expect((await loads(textOf(...rules))).rules).toEqual(rules)
  })
})

describe('a file with no DECIDE rule loads as before', () => {
  test('priority-policy.json loads with the same rules', async () => {
    const text = readFileSync(POLICY_FILE, 'utf8')
    expect(await loads(text)).toEqual(JSON.parse(text))
  })

  test.each(['ALLOW', 'ASK', 'DENY'])('a %s rule with no decider loads, with its scope', async (verdict) => {
    const rules = [
      { id: 'plain', kinds: ['continue'], verdict },
      { id: 'steer-one', kinds: ['reply'], verdict, scope: 'steer' },
    ]
    expect((await loads(textOf(...rules))).rules).toEqual(rules)
  })

  test('a file with no rules loads', async () => {
    expect(await loads(textOf())).toEqual({ version: 1, rules: [] })
  })
})

describe('an invalid DECIDE rule fails with a PolicyFileError that names the rule id', () => {
  test('a DECIDE rule with no decider', async () => {
    const { decider: _decider, ...bare } = DECIDE_RULE
    const failed = await failure(textOf(bare))
    expect(failed.ruleId).toBe(DECIDE_RULE.id)
    expect(failed.message).toContain(DECIDE_RULE.id)
    expect(failed.reason.length).toBeGreaterThan(0)
  })

  test.each(['ALLOW', 'DENY'])('a decider on a %s rule', async (verdict) => {
    const failed = await failure(textOf({ id: 'stray-decider', kinds: ['reply'], verdict, decider: DECIDER }))
    expect(failed.ruleId).toBe('stray-decider')
    expect(failed.message).toContain('stray-decider')
  })

  // Main agent, 2026-12-16: the answer switch turns a DECIDE rule off by setting ASK, and keeps the decider so that it can turn it on again.
  test('a decider on an ASK rule loads and is kept, unused', async () => {
    const file = await loads(textOf({ id: 'switched-off', kinds: ['reply'], verdict: 'ASK', decider: DECIDER }))
    expect(file.rules[0]).toMatchObject({ id: 'switched-off', verdict: 'ASK', decider: expect.objectContaining({ url: DECIDER.url }) })
  })

  test.each([
    ['no url', { url: undefined }],
    ['a url that is a number', { url: 5 }],
    ['a url that is not a URL', { url: 'not a url' }],
    ['a url with the scheme ftp', { url: 'ftp://127.0.0.1/decide' }],
    ['a url with the scheme file', { url: 'file:///etc/passwd' }],
    ['an empty url', { url: '' }],
    ['timeout_ms 0', { timeout_ms: 0 }],
    ['a negative timeout_ms', { timeout_ms: -5 }],
    ['a timeout_ms that is a string', { timeout_ms: '800' }],
    ['a timeout_ms over 10000', { timeout_ms: 10001 }],
    ['no allow_at', { allow_at: undefined }],
    ['allow_at 0', { allow_at: 0, deny_at: undefined }],
    ['a negative allow_at', { allow_at: -0.1, deny_at: undefined }],
    ['an allow_at over 1', { allow_at: 1.5 }],
    ['an allow_at that is a string', { allow_at: '0.9' }],
    ['a deny_at equal to allow_at', { allow_at: 0.9, deny_at: 0.9 }],
    ['a deny_at above allow_at', { allow_at: 0.9, deny_at: 0.95 }],
    ['a deny_at that is a string', { deny_at: 'low' }],
    ['an auth_env in lower case', { auth_env: 'decider_key' }],
    ['an auth_env that starts with a digit', { auth_env: '1KEY' }],
    ['an auth_env with a space', { auth_env: 'KEY NAME' }],
    ['an empty auth_env', { auth_env: '' }],
    ['an auth_env that is a number', { auth_env: 5 }],
  ])('a decider with %s', async (_name, patch) => {
    const failed = await failure(textOf(decideWith(patch)))
    expect(failed.ruleId).toBe(DECIDE_RULE.id)
    expect(failed.message).toContain(DECIDE_RULE.id)
    expect(failed.reason.length).toBeGreaterThan(0)
  })

  test.each([
    ['a string', 'http://127.0.0.1:62610/decide'],
    ['null', null],
    ['a list', [DECIDER]],
    ['a number', 5],
  ])('a decider that is %s', async (_name, decider) => {
    expect((await failure(textOf({ ...DECIDE_RULE, decider }))).ruleId).toBe(DECIDE_RULE.id)
  })

  test('the error names the invalid rule when other rules of the file are valid', async () => {
    const rules = [{ id: 'allow-continue', kinds: ['continue'], verdict: 'ALLOW' }, decideWith({ allow_at: 2 }), { id: 'deny-interrupt', kinds: ['interrupt'], verdict: 'DENY' }]
    expect((await failure(textOf(...rules))).ruleId).toBe(DECIDE_RULE.id)
  })

  test('the first invalid rule names the error, and a second invalid rule is not reported', async () => {
    const rules = [{ id: 'first-bad', kinds: ['reply'], verdict: 'DECIDE' }, { ...decideWith({ url: 'nope' }), id: 'second-bad' }]
    expect((await failure(textOf(...rules))).ruleId).toBe('first-bad')
  })
})

describe('a file that is not a policy file fails with a PolicyFileError', () => {
  test.each([
    ['text that is not JSON', '{ "version": 1, "rules": [ { "id": "orchestrator-reply", '],
    ['JSON that is not an object', '[1, 2]'],
    ['another version', JSON.stringify({ version: 2, rules: [] })],
    ['rules that are not a list', JSON.stringify({ version: 1, rules: 'orchestrator-reply' })],
    ['a rule with no kinds', textOf({ id: 'no-kinds', verdict: 'ALLOW' })],
    ['a rule with kinds that are not strings', textOf({ id: 'bad-kinds', kinds: [1], verdict: 'ALLOW' })],
    ['a rule with no id', textOf({ kinds: ['reply'], verdict: 'ALLOW' })],
  ])('%s', async (_name, text) => {
    await failure(text)
  })

  test('a verdict that is not a verdict names the rule', async () => {
    const failed = await failure(textOf({ id: 'maybe-reply', kinds: ['reply'], verdict: 'MAYBE' }))
    expect(failed.ruleId).toBe('maybe-reply')
  })

  test('a scope other than steer names the rule', async () => {
    const failed = await failure(textOf({ id: 'wide-scope', kinds: ['reply'], verdict: 'ALLOW', scope: 'everything' }))
    expect(failed.ruleId).toBe('wide-scope')
  })
})
