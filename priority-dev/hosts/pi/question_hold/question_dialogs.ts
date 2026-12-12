// The host dialogs for a question that no pane holds: one `select` for each question, and `input` under Other (IxD 5.4, 7.3).
// A multi-select question runs `select` again until the person picks the item Done. A cancelled dialog declines the whole call.
import type { ExtensionContext } from '@earendil-works/pi-coding-agent'
import { DECLINED, answerOf, heldAfter, typedOr } from '../core/cards_generation/held_question'
import type { AskResult } from '../core/cards_generation/held_question'
import type { HeldQuestion, Question } from '../core/cards_generation/reading'

const OTHER = 'Other'
const DONE = 'Done'

const titleOf = (q: Question) => (q.header ? `${q.header}: ${q.question}` : q.question)

// What one dialog did to a question: the held call after it, and whether the question is answered. Null means the person cancelled.
type Step = { held: HeldQuestion; done: boolean } | null

async function step(ctx: ExtensionContext, held: HeldQuestion, i: number): Promise<Step> {
  const q = held.questions[i] as Question
  const several = q.multiSelect === true
  const picks = held.picks[i] ?? []
  const labels = q.options.map((o) => (several ? `${picks.includes(o.label) ? '[x]' : '[ ]'} ${o.label}` : o.label))
  const choice = await ctx.ui.select(titleOf(q), [...labels, OTHER, ...(several ? [DONE] : [])])
  if (choice === undefined) return null
  if (choice === DONE) return { held, done: typedOr(held, i).length > 0 }
  if (choice === OTHER) {
    const text = (await ctx.ui.input(q.question, ''))?.trim()
    return text ? { held: heldAfter(held, { kind: 'other', i, text }), done: true } : { held, done: false }
  }
  const at = labels.indexOf(choice)
  return at < 0 ? null : { held: heldAfter(held, { kind: 'pick', i, label: (q.options[at] as Question['options'][number]).label }), done: !several }
}

// Runs the dialogs of one question until it is answered. Null when the person cancelled.
async function askOne(ctx: ExtensionContext, held: HeldQuestion, i: number): Promise<HeldQuestion | null> {
  let now: Step = { held, done: false }
  while (now && !now.done) now = await step(ctx, now.held, i)
  return now?.held ?? null
}

export async function askInDialogs(ctx: ExtensionContext, toolUseId: string, questions: Question[]): Promise<AskResult> {
  let held: HeldQuestion = { toolUseId, questions, picks: {}, other: {}, notice: '' }
  for (let i = 0; i < questions.length; i++) {
    const next = await askOne(ctx, held, i)
    if (!next) return { questions, answers: {}, response: DECLINED }
    held = next
  }
  return answerOf(held)
}
