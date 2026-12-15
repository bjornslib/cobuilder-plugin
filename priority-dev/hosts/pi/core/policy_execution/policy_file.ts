// policy_file: the text of a policy file becomes validated data. A file with one invalid rule does not load (contracts.md, "A file rule with a decider").
// A rule with the verdict DECIDE needs a decider: an HTTP endpoint that answers for the engineer. A decider on an ASK rule loads and stays unused,
// as the answer switch of the Durable host turns a DECIDE rule off to ASK and keeps the decider.

/** The HTTP endpoint of a DECIDE rule. `timeout_ms` is 1 to 10000 (default 800). `allow_at` is above 0 and at most 1. `deny_at` is below `allow_at`. `auth_env` names an env var. */
export type DeciderRule = { url: string; timeout_ms: number; auth_env?: string; allow_at: number; deny_at?: number }
export type RuleVerdict = 'ALLOW' | 'ASK' | 'DENY' | 'DECIDE'
export type FileRule = { id: string; kinds: string[]; verdict: RuleVerdict; scope?: 'steer'; decider?: DeciderRule }
export type PolicyFile = { version: 1; rules: FileRule[] }

const DEFAULT_TIMEOUT_MS = 800
const MAX_TIMEOUT_MS = 10000
const VERDICTS: readonly string[] = ['ALLOW', 'ASK', 'DENY', 'DECIDE']
const ENV_NAME = /^[A-Z_][A-Z0-9_]*$/

/** A policy file that does not load. `ruleId` names the invalid rule, or is null when the fault is in the file as a whole. */
export class PolicyFileError extends Error {
  readonly ruleId: string | null
  readonly reason: string
  constructor(ruleId: string | null, reason: string) {
    super(ruleId === null ? reason : `rule ${ruleId}: ${reason}`)
    this.name = 'PolicyFileError'
    this.ruleId = ruleId
    this.reason = reason
  }
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

function isHttpUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false
  try {
    const { protocol } = new URL(value)
    return protocol === 'http:' || protocol === 'https:'
  } catch {
    return false
  }
}

/** The decider of rule `id` with its default, or the reason that it is invalid. */
function deciderOf(id: string, data: unknown): DeciderRule {
  const fail = (reason: string): never => {
    throw new PolicyFileError(id, reason)
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return fail('the decider is not an object')
  const { url, timeout_ms, auth_env, allow_at, deny_at } = data as Record<string, unknown>
  if (!isHttpUrl(url)) return fail('the decider url is not an http or https URL')
  if (timeout_ms !== undefined && (!isNumber(timeout_ms) || timeout_ms < 1 || timeout_ms > MAX_TIMEOUT_MS)) return fail(`the decider timeout_ms is not a number from 1 to ${MAX_TIMEOUT_MS}`)
  if (!isNumber(allow_at) || allow_at <= 0 || allow_at > 1) return fail('the decider allow_at is not a number above 0 and at most 1')
  if (deny_at !== undefined && (!isNumber(deny_at) || deny_at < 0 || deny_at >= allow_at)) return fail('the decider deny_at is not a number from 0 and below allow_at')
  if (auth_env !== undefined && (typeof auth_env !== 'string' || !ENV_NAME.test(auth_env))) return fail('the decider auth_env is not the name of an env var, in capitals')
  return {
    url: url as string,
    timeout_ms: (timeout_ms as number | undefined) ?? DEFAULT_TIMEOUT_MS,
    ...(auth_env === undefined ? {} : { auth_env: auth_env as string }),
    allow_at,
    ...(deny_at === undefined ? {} : { deny_at }),
  }
}

function ruleOf(data: unknown): FileRule {
  const rule = (typeof data === 'object' && data !== null ? data : {}) as Record<string, unknown>
  if (typeof rule.id !== 'string') throw new PolicyFileError(null, 'a rule has no id')
  const id = rule.id
  if (!Array.isArray(rule.kinds) || !rule.kinds.every((kind) => typeof kind === 'string')) throw new PolicyFileError(id, 'it has no list of kinds')
  if (typeof rule.verdict !== 'string' || !VERDICTS.includes(rule.verdict)) throw new PolicyFileError(id, `it has the verdict ${String(rule.verdict)}`)
  if (rule.scope !== undefined && rule.scope !== 'steer') throw new PolicyFileError(id, `it has the scope ${String(rule.scope)}`)
  if (rule.decider === undefined) {
    if (rule.verdict === 'DECIDE') throw new PolicyFileError(id, 'a DECIDE rule needs a decider')
    return rule as FileRule
  }
  if (rule.verdict === 'ALLOW' || rule.verdict === 'DENY') throw new PolicyFileError(id, `a decider on a ${rule.verdict} rule is not allowed`)
  return { ...rule, decider: deciderOf(id, rule.decider) } as FileRule
}

/** The data of the policy file text `text`. Throws PolicyFileError for text that is not JSON, for another shape, and for the first invalid rule. */
export function parsePolicyFile(text: string): PolicyFile {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch (error) {
    throw new PolicyFileError(null, error instanceof Error ? error.message : String(error))
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new PolicyFileError(null, 'the file is not a JSON object')
  const { version, rules } = data as { version?: unknown; rules?: unknown }
  if (version !== 1) throw new PolicyFileError(null, `version is ${String(version)}, not 1`)
  if (!Array.isArray(rules)) throw new PolicyFileError(null, 'rules is not a list')
  return { ...(data as object), version: 1, rules: rules.map(ruleOf) }
}
