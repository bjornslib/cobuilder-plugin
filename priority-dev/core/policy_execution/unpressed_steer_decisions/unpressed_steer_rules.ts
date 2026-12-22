// The five rules of the unpressed steer, as rules of the policy. They apply to a steer to a child: a `continue` or `reply` action whose payload holds a `childId`.
// `unknown-team-lead` also applies to a `board-steer`.
// The first DENY wins, then the first ASK, then the first ALLOW. The ALLOW still passes the two ADR-0053 guards of evaluate, so it needs `score_holds`.
import type { Action, State } from '../evaluate'
import type { Rule } from '../priority_policy'

// The longest steer that the policy lets pass, in characters.
export const MAX_STEER_CHARS = 4000

// `isSteer` counts a `board-post` for the steer scope. It names no child: the file rule with scope "steer" decides it. No rule below lists its kind.
export const isSteer = (action: Action): boolean =>
  action.kind === 'board-post' || ((action.kind === 'continue' || action.kind === 'reply') && typeof action.payload.childId === 'string')

// True when the steps hold a `continue` step with this text, among the steps that `stepIds` names (all of them when it names none).
// `stepIds` count from 0. A `continue` step with no text sends the word "continue".
export function continueStepSent(steps: Record<string, unknown>[], text: unknown, stepIds?: unknown): boolean {
  const named = Array.isArray(stepIds) ? stepIds.map((index) => steps[index as number]) : steps
  return named.some((step) => step?.kind === 'continue' && (step.text ?? 'continue') === text)
}

const steerWhen = (test: (action: Action, state: State) => boolean) => (action: Action, state: State) => isSteer(action) && test(action, state)

export const UNPRESSED_STEER_RULES: Rule[] = [
  {
    id: 'unknown-team-lead',
    kinds: ['continue', 'reply', 'board-steer'],
    verdict: 'DENY',
    when: (action, state) => (isSteer(action) || action.kind === 'board-steer') && !(state.teamLeads ?? []).includes(action.payload.childId as string),
  },
  {
    id: 'needs-human-or-abstain',
    kinds: ['continue'],
    verdict: 'DENY',
    when: steerWhen((_action, state) => state.newest?.reading.result?.needs_human === true || (state.newest?.reading.result?.abstain ?? null) !== null),
  },
  {
    id: 'stale-reading',
    kinds: ['continue', 'reply'],
    verdict: 'DENY',
    when: steerWhen((action, state) => typeof action.payload.readingHash === 'string' && action.payload.readingHash !== state.newest?.readingHash),
  },
  {
    id: 'steer-too-long',
    kinds: ['continue', 'reply'],
    verdict: 'DENY',
    when: steerWhen((action) => typeof action.payload.text === 'string' && action.payload.text.length > MAX_STEER_CHARS),
  },
  {
    id: 'steer-d1-continue',
    kinds: ['continue'],
    verdict: 'ALLOW',
    when: steerWhen((action, state) => continueStepSent(state.newest?.reading.result?.steps ?? [], action.payload.text, action.payload.stepIds)),
  },
]
