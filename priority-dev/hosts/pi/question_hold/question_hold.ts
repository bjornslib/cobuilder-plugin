// The `AskUserQuestion` tool of the Pi package: with the reader on, a main-loop call is held in the pane until Send or Decline (epic-E7-design, "Held call, step by step (Pi)").
// Probe E1 showed that a Pi tool `execute()` can wait 190 s and the answer still reaches the model. Any other call opens the host dialogs.
import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent'
import { DECLINED, allAnswered, answerOf, heldAfter } from '../core/cards_generation/held_question'
import type { AskResult, HeldChange } from '../core/cards_generation/held_question'
import type { HeldQuestion, Question } from '../core/cards_generation/reading'
import type { Ports } from '../core/host_ports'
import type { ReaderQueue, StopJob } from '../core/queue_reader/reader_queue'
import { inDialog } from '../draft_sending/dialog_guard'
import type { DialogGuard } from '../draft_sending/dialog_guard'
import { askInDialogs } from './question_dialogs'
import { diskWriter, questionsOf, writeQuestionFile } from './question_file'
import type { OverlayHandle } from '../reader_pane/reader_pane'
import type { SettingsResult } from '../reader_pane/reader_settings'
import type { Answered } from '../draft_sending/session_marks'

export const ASK_TOOL = 'AskUserQuestion'

export type AskParams = { questions: Question[] }
export type AskToolResult = { content: [{ type: 'text'; text: string }]; details: AskResult; isError?: true }

export type QuestionHold = {
  execute(toolCallId: string, params: AskParams, signal: AbortSignal | undefined, ctx: ExtensionContext): Promise<AskToolResult>
  // The pane calls these: `s`, `d`, a pick, and `o`.
  send(): Promise<void>
  decline(): void
  pick(i: number, label: string): void
  other(i: number): Promise<void>
  held(): HeldQuestion | null
  // The next prompt removes the card, and the call ends with no answer.
  drop(): void
}

export type QuestionHoldDeps = {
  ports: Ports
  queue: ReaderQueue
  getSettings(): Promise<SettingsResult>
  isOn(): boolean
  isMainLoop(ctx: ExtensionContext): boolean
  openPane(focus: boolean): Promise<OverlayHandle | null>
  redraw(): void
  // The answers of a sent call go on the mark of its reading, now or when the reading lands.
  recordAnswers(a: Answered): void
  // The card is gone, so the focus goes back to the editor.
  unfocus?(): void
  // The mark of the pane's own dialog (the o key).
  dialog?: DialogGuard
}

// The text that the model reads. The details hold the same answer as data.
function resultOf(r: AskResult): AskToolResult {
  const pairs = Object.entries(r.answers).map(([q, a]) => `"${q}"="${a}"`)
  const text = r.response ?? `User has answered your questions: ${pairs.join(', ')}. You can now continue with the user's answers in mind.`
  return { content: [{ type: 'text', text }], details: r }
}

const failure = (questions: Question[], text: string): AskToolResult => ({ content: [{ type: 'text', text }], details: { questions, answers: {} }, isError: true })

// One call of the tool: its id, its questions, the abort signal, and the session context.
type Call = { id: string; questions: Question[]; signal: AbortSignal | undefined; ctx: ExtensionContext }

// The result for a call that no card can hold, or null for a call that may. An interrupted call ends with an error.
function refusal(call: Call): AskToolResult | null {
  if (!call.ctx.hasUI) return failure(call.questions, 'No person can answer this question: the session has no user interface.')
  if (!call.questions.length) return failure([], 'The call holds no questions.')
  if (call.signal?.aborted) throw new Error('The question was interrupted.')
  return null
}

function questionJob(d: QuestionHoldDeps, call: Call, file: string): StopJob {
  const session = call.ctx.sessionManager
  return {
    sessionId: session.getSessionId(),
    transcript: session.getSessionFile() ?? '',
    repo: call.ctx.cwd,
    at: new Date(d.ports.clock.now()).toISOString(),
    lastMessage: '',
    question: { toolUseId: call.id, questions: call.questions, file },
  }
}

// Writes the question file and queues the reading. False when either fails: the call then goes to the dialogs.
async function startReading(d: QuestionHoldDeps, call: Call, devDir: string): Promise<boolean> {
  try {
    await d.queue.enqueue(questionJob(d, call, await writeQuestionFile(diskWriter, devDir, call.id, call.questions)))
    return true
  } catch {
    return false
  }
}

const dialogs = async (call: Call): Promise<AskToolResult> => resultOf(await askInDialogs(call.ctx, call.id, call.questions))

export function createQuestionHold(d: QuestionHoldDeps): QuestionHold {
  let held: HeldQuestion | null = null
  let ctxOfHeld: ExtensionContext | undefined
  let pending: PromiseWithResolvers<AskResult> | null = null
  // One call holds at a time. It is set before the first await, so a parallel call goes to the dialogs.
  let busy = false

  // The card goes, and so does the pending call. The caller settles the promise.
  function close(): PromiseWithResolvers<AskResult> | null {
    const done = pending
    held = null
    pending = null
    d.redraw()
    d.unfocus?.()
    return done
  }

  function drop(): void {
    close()?.reject(new Error('The question was withdrawn before the person answered.'))
  }

  const change = (c: HeldChange) => {
    if (!held) return
    held = heldAfter(held, c)
    d.redraw()
  }

  async function hold(call: Call, devDir: string): Promise<AskToolResult> {
    if (!(await startReading(d, call, devDir))) return dialogs(call)
    held = { toolUseId: call.id, questions: call.questions, picks: {}, other: {}, notice: '' }
    ctxOfHeld = call.ctx
    const mine = Promise.withResolvers<AskResult>()
    pending = mine
    if (!(await d.openPane(true))) {
      if (pending === mine) close()
      return dialogs(call)
    }
    call.signal?.addEventListener('abort', () => pending === mine && drop(), { once: true })
    return resultOf(await mine.promise)
  }

  // The reader on, the main loop, and good settings hold the call. Anything else opens the dialogs and reads nothing.
  async function route(call: Call): Promise<AskToolResult> {
    const mayHold = d.isOn() && d.isMainLoop(call.ctx) && !busy
    if (mayHold) busy = true
    try {
      const settings = mayHold ? await d.getSettings() : null
      return settings?.ok ? await hold(call, settings.settings.priority_dev_dir) : await dialogs(call)
    } finally {
      if (mayHold) busy = false
    }
  }

  return {
    async execute(id, params, signal, ctx) {
      const call: Call = { id, questions: questionsOf(params) ?? [], signal, ctx }
      return refusal(call) ?? route(call)
    },
    async send() {
      if (!held) return
      if (!allAnswered(held)) return change({ kind: 'notice', text: 'Answer each question first' })
      const result = answerOf(held)
      d.recordAnswers({ toolUseId: held.toolUseId, answers: result.answers })
      close()?.resolve(result)
    },
    decline() {
      const questions = held?.questions ?? []
      if (held) close()?.resolve({ questions, answers: {}, response: DECLINED })
    },
    pick: (i, label) => change({ kind: 'pick', i, label }),
    async other(i) {
      const q = held?.questions[i]
      const text = q ? await inDialog(d.dialog, async () => ctxOfHeld?.ui.input(q.question, held?.other[i] ?? '')) : undefined
      if (text !== undefined) change({ kind: 'other', i, text })
    },
    held: () => held,
    drop,
  }
}

export type OmpAskBranch = 'hold' | 'dialog-only'

// probe-record.md (priority-dev/probes/host-probe/), section "Question holds", line 152: "This run shows the call cannot be held through to the tool".
// OMP runs its own Ask form and discards the pane answer, so the branch is 'dialog-only'.
export const OMP_ASK_BRANCH: OmpAskBranch = 'dialog-only'

// With 'dialog-only' the package adds nothing for the OMP `ask` call: the host dialog stays in charge, and `pi` and `hold` stay untouched.
export function registerOmpAsk(_pi: Pick<ExtensionAPI, never>, _hold: QuestionHold, _d: Pick<QuestionHoldDeps, 'isOn' | 'isMainLoop'>): void {}
