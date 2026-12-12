// Send and Edit (IxD 4.1, 5.2). Send submits the draft as the person. Edit puts it in the prompt box.
// Both record what they did on the mark and clear the selection. Nothing reaches the session without one of them (ADR-0051).
import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { markAfter } from '../core/cards_generation/act_state'
import { draftOf } from '../core/cards_generation/draft_text'
import type { Act, Mark, Reading, Sent } from '../core/cards_generation/reading'

export const NOTHING_TO_SEND = 'Nothing to send yet'
export const NO_EDITOR = 'The prompt box is not available'

type Done = { mark: Mark; act: Act }
type Refused = { notice: string }

const cleared = (act: Act): Act => ({ ...act, steps: [], picks: {}, other: {}, notice: '' })

const draftFor = (reading: Reading, act: Act) => draftOf(reading.result?.steps ?? [], act.steps, act.picks, act.other)

function done(how: Sent['how'], draft: { text: string; steps: number[] }, act: Act, mark: Mark | undefined): Done {
  const at = new Date().toISOString()
  return { mark: markAfter(mark, { sent: { how, steps: draft.steps, text: draft.text, at } }, at), act: cleared(act) }
}

// Awaits the host: OMP waits for sendUserMessage, and Pi does not, so awaiting works in both.
export async function sendDraft(pi: ExtensionAPI, _ctx: ExtensionContext, reading: Reading, act: Act, mark: Mark | undefined): Promise<Done | Refused> {
  const draft = draftFor(reading, act)
  if (!draft.steps.length) return { notice: NOTHING_TO_SEND }
  await pi.sendUserMessage(draft.text)
  return done('submit', draft, act, mark)
}

export function editDraft(ctx: ExtensionContext, reading: Reading, act: Act, mark?: Mark): Done | Refused {
  const draft = draftFor(reading, act)
  if (!draft.steps.length) return { notice: NOTHING_TO_SEND }
  if (typeof ctx.ui.setEditorText !== 'function') return { notice: NO_EDITOR }
  ctx.ui.setEditorText(draft.text)
  return done('fill', draft, act, mark)
}
