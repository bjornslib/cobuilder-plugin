import { logLine } from './probe_log'

export type HoldMode = 'hold' | 'pass' | 'off'
export type HoldOutcome = { block: true; reason: string } | { result: unknown } | undefined

type QuestionCall = { toolName: string; input: unknown }
type OpenPane = () => Promise<unknown>

export async function holdCall(call: QuestionCall, mode: HoldMode, openPane?: OpenPane): Promise<HoldOutcome> {
  if ((call.toolName !== 'ask' && call.toolName !== 'AskUserQuestion') || mode === 'off') return undefined
  if (mode === 'pass') {
    logLine({ kind: 'question', event: 'passed' })
    return undefined
  }

  logLine({ kind: 'question', event: 'caught' })
  const started = Date.now()
  try {
    if (!openPane) throw new Error('probe pane is unavailable')
    const answer = await openPane()
    logLine({ kind: 'question', event: 'answered', detail: { elapsedMs: Date.now() - started } })
    return { result: answer }
  } catch (error) {
    logLine({ kind: 'question', event: 'error', detail: { message: error instanceof Error ? error.message : String(error) } })
    return undefined
  }
}
