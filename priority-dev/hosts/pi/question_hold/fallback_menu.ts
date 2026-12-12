// The menu of the fallback surface (IxD 7.3): the host draws no overlay, so one ctx.ui.select lists the steps and the actions.
// Each entry calls the same action as the key of the pane. A decide step opens one dialog for each of its questions.
import type { ExtensionContext } from '@earendil-works/pi-coding-agent'
import { isDecide } from '../reader_pane/pane_model'
import type { Current, PaneActions, PaneModel, Step } from '../reader_pane/pane_model'

export type FallbackActs = { model(): PaneModel; actions: PaneActions }

// An entry with no `run` only closes the menu. An entry that `closes` ends the menu when its action works.
export type MenuEntry = { label: string; run?: () => Promise<void> | void; closes?: boolean }

const OTHER = 'Other…'

// One dialog for each question: a pick enters the draft, and Other opens the input dialog. Cancel stops the questions.
async function decideDialog(ctx: ExtensionContext, step: Step, i: number, d: FallbackActs): Promise<void> {
  for (const [j, q] of (step.detail?.questions ?? []).entries()) {
    const key = `${i}.${j}`
    const picked = d.model().act.picks[key] ?? []
    const shown = q.options.map((o) => `${picked.includes(o.label) ? '[x]' : '[ ]'} ${o.label}`)
    const choice = await ctx.ui.select(q.ask, [...shown, ...(q.free_text ? [OTHER] : [])])
    if (choice === undefined) return
    const option = q.options[shown.indexOf(choice)]
    if (choice === OTHER) await d.actions.other(key)
    else if (option) d.actions.pick(key, option.label, q.multi_select === true)
  }
}

const KEY_ACTIONS: Record<string, (a: PaneActions) => Promise<void> | void> = {
  s: (a) => a.send(),
  e: (a) => a.edit(),
  r: (a) => a.mark('right'),
  w: (a) => a.mark('wrong'),
}

// Without `d` the entries only list the steps. With it, a step toggles and the actions run.
export function menuEntries(ctx: ExtensionContext, d: FallbackActs | undefined, now: Current): MenuEntry[] {
  const steps = (now.shown.result?.steps ?? []) as Step[]
  const rows = now.view.steps
    .filter((v) => v.no !== null)
    .map((v): MenuEntry => {
      const label = `${v.selected ? '[x]' : v.sendable ? '[ ]' : '[-]'} ${v.no}. ${v.text}`
      const step = steps[v.i]
      if (!d || !v.sendable || !step) return { label }
      return { label, run: () => (isDecide(step) ? decideDialog(ctx, step, v.i, d) : d.actions.toggleStep(v.i)) }
    })
  if (!d) return [...rows, { label: 'Close' }]
  const keys = now.view.keys.flatMap((k): MenuEntry[] => {
    const run = KEY_ACTIONS[k.key]
    return run ? [{ label: k.label, run: () => run(d.actions), closes: k.key === 's' || k.key === 'e' }] : []
  })
  return [...rows, ...keys, { label: 'Note', run: () => d.actions.note() }, { label: 'Close' }]
}
