// RED support for the policy_execution tests: the action kinds, builders for an Action and a State, and a Reading that holds.
// Nothing here imports the code under test, so a missing module fails an assertion in the test, not the import of this file.
//
// The contract that these tests pin (the reading of slice 11; the types come from the pi-extension program design, E9):
//   Action  = { kind, payload, author: 'orchestrator' | 'human' }
//   State   = { newest: { reading, readingHash } | null, readingHash, teamLeads?: string[] }
//             `readingHash` is the hash of the Reading that the action answers. The action is not about the newest Reading when it differs from newest.readingHash.
//   Policy  = { version: 1, rules: { id, kinds, verdict, when?: (action, state) => boolean }[] }
//   A steer action (the actions of the steer gate) holds `childId` and `text` in its payload, and `stepIds` and `readingHash` when the call names them.
import { goldenFiles, type GoldenFile } from './golden_files'

export const ALL_KINDS = [
  'reply',
  'continue',
  'continue_until',
  'approve_permission',
  'deny_permission',
  'pick_option',
  'approve_gate',
  'send_feedback',
  'interrupt',
  'ask_human',
  'snooze',
  'dismiss',
  'set_priority_hint',
  'notify',
  'board-post',
  'board-steer',
] as const

// The actions that reach the child (ADR-0053): the two guards apply to them.
export const REACHES_CHILD = ['reply', 'continue', 'continue_until', 'approve_permission', 'deny_permission', 'pick_option', 'approve_gate', 'send_feedback', 'interrupt'] as const

// The actions that reach only the person: the guards leave their verdict alone.
export const PERSON_ONLY = ['ask_human', 'snooze', 'dismiss', 'set_priority_hint', 'notify'] as const

// The starting verdicts of schemas.md section 4 for an action with no payload, before the guards.
// `approve_permission` and `pick_option` depend on their payload (a read-only tool, the agent's own recommendation), so they are not here.
export const START_VERDICT: Record<string, 'ALLOW' | 'ASK'> = {
  reply: 'ASK',
  continue: 'ALLOW',
  continue_until: 'ASK',
  deny_permission: 'ALLOW',
  approve_gate: 'ASK',
  send_feedback: 'ASK',
  interrupt: 'ASK',
  ask_human: 'ALLOW',
  snooze: 'ALLOW',
  dismiss: 'ALLOW',
  set_priority_hint: 'ALLOW',
  notify: 'ALLOW',
}

export const NEWEST_HASH = 'hash-newest'
export const CHILD = 'team-lead-7'
export const CONTINUE_TEXT = 'Run the tests again.'
export const REPLY_TEXT = 'Use the session store for the marks.'

export type Reading = GoldenFile['reading']
export type Action = { kind: string; payload: Record<string, unknown>; author: 'orchestrator' | 'human' }
export type State = { newest: { reading: Reading; readingHash: string } | null; readingHash: string; teamLeads?: string[] }
export type Rule = { id: string; kinds: string[]; verdict: 'ALLOW' | 'ASK' | 'DENY'; when?: (action: Action, state: State) => boolean }
export type Policy = { version: 1; rules: Rule[] }

export const action = (kind: string, payload: Record<string, unknown> = {}, author: Action['author'] = 'orchestrator'): Action => ({ kind, payload, author })

// The Reading of a stop that a steer may follow, and that every guard accepts: a turn end, score_holds true, no needs_human, no abstain,
// a `reply` step (index 0) and a `continue` step (index 1). `patch` changes the Reading, `resultPatch` changes its result.
export async function holdingReading(patch: Reading = {}, resultPatch: Reading = {}): Promise<Reading> {
  const turnEnd = (await goldenFiles()).find((g) => g.name === 'turn-end') as GoldenFile
  const reading = structuredClone(turnEnd.reading)
  reading.stop_kind = 'turn_end'
  reading.score_holds = true
  reading.result = {
    status: 'done',
    needs_human: false,
    priority: 'P2',
    steps: [
      { kind: 'reply', text: REPLY_TEXT },
      { kind: 'continue', text: CONTINUE_TEXT },
    ],
    abstain: null,
    ...resultPatch,
  }
  return { ...reading, ...patch }
}

// A State whose newest Reading is `reading`, and which the action answers. `extra` overrides any field.
export function stateOf(reading: Reading | null, extra: Partial<State> = {}): State {
  return {
    newest: reading === null ? null : { reading, readingHash: NEWEST_HASH },
    readingHash: NEWEST_HASH,
    teamLeads: [CHILD],
    ...extra,
  }
}

// A steer of the steer gate. `kind` is `continue` for a steer that sends a D1 continue step unchanged, and `reply` for any other text.
export function steer(payload: Record<string, unknown> = {}, kind: 'continue' | 'reply' = 'continue'): Action {
  return action(kind, { childId: CHILD, text: CONTINUE_TEXT, ...payload })
}

// The four conditions of the second ADR-0053 guard, each as the patch that breaks it. The newest Reading is a different one for the last two.
export const BROKEN_CONDITIONS: { name: string; patch: Reading; resultPatch: Reading; state?: Partial<State> }[] = [
  { name: 'score_holds is false', patch: { score_holds: false }, resultPatch: {} },
  { name: 'score_holds is absent', patch: { score_holds: undefined }, resultPatch: {} },
  { name: 'needs_human is true', patch: {}, resultPatch: { needs_human: true } },
  { name: 'the Reading abstains', patch: {}, resultPatch: { abstain: { reason: 'brief_too_large' } } },
  { name: 'the call names an older Reading', patch: {}, resultPatch: {}, state: { readingHash: 'hash-older' } },
]
