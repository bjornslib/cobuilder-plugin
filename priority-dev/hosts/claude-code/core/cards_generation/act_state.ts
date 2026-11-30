// The pure forms of the changes that a press makes to the selection of a card and to a mark.
import type { Act, Mark } from './reading'

export const EMPTY_ACT: Act = { n: 0, steps: [], picks: {}, other: {}, summaryClosed: false, open: null, notice: '' }

export type ActChange =
  | { kind: 'toggle-step'; i: number }
  | { kind: 'pick'; key: string; label: string; multi: boolean }
  | { kind: 'answer'; key: string; text: string }
  | { kind: 'toggle-summary' }
  | { kind: 'open'; n: number | null }

// The selection belongs to one reading. A newer reading starts with an empty one.
export function actForReading(act: Act, newest: number): Act {
  return act.n === newest ? act : { ...EMPTY_ACT, summaryClosed: act.summaryClosed, open: act.open }
}

const withStep = (act: Act, key: string): number[] => {
  const step = Number(key.split('.')[0])
  return act.steps.includes(step) ? act.steps : [...act.steps, step]
}

// A pick selects its step. A single-choice question keeps one pick.
function picked(act: Act, key: string, label: string, multi: boolean): Act {
  const old = act.picks[key] ?? []
  const next = old.includes(label) ? old.filter((l) => l !== label) : multi ? [...old, label] : [label]
  return { ...act, notice: '', picks: { ...act.picks, [key]: next }, steps: withStep(act, key) }
}

export function actAfter(act: Act, change: ActChange): Act {
  switch (change.kind) {
    case 'toggle-step': {
      const on = act.steps.includes(change.i)
      return { ...act, notice: '', steps: on ? act.steps.filter((s) => s !== change.i) : [...act.steps, change.i] }
    }
    case 'pick': return picked(act, change.key, change.label, change.multi)
    case 'answer': return { ...act, notice: '', other: { ...act.other, [change.key]: change.text }, steps: withStep(act, change.key) }
    case 'toggle-summary': return { ...act, summaryClosed: !act.summaryClosed }
    case 'open': return { ...act, open: change.n }
  }
}

// A mark with no verdict and no note, changed by `change`, with its time set to `at`.
export function markAfter(mark: Mark | undefined, change: Partial<Mark>, at: string): Mark {
  const old = mark ?? { verdict: null, note: '' }
  return { ...old, ...change, at }
}
