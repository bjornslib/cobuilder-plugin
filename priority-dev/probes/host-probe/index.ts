import { logLine } from './probe_log'
import { holdCall, type HoldMode } from './question_hold'

interface OverlayHandle {
  focus(): void
}

interface ProbeComponent {
  render(width: number): string[]
  handleInput(data: string): void
  dispose(): void
}

interface ExtensionContext {
  ui: {
    custom(
      factory: (
        tui: { requestRender(): void },
        theme: unknown,
        keybindings: Record<string, unknown>,
        done: (result?: unknown) => void,
      ) => ProbeComponent | Promise<ProbeComponent>,
      options?: {
        overlay?: boolean
        overlayOptions?: { anchor?: string; nonCapturing?: boolean }
        onHandle?(handle: OverlayHandle): void
      },
    ): Promise<unknown>
  }
}

type Handler = (event: Record<string, unknown>, ctx: ExtensionContext) => unknown

interface ProbeTool {
  name: string
  label: string
  description: string
  parameters: { type: 'object'; properties: Record<string, unknown>; additionalProperties: boolean }
  execute(
    id: string,
    params: unknown,
    signal: undefined,
    update: undefined,
    ctx: ExtensionContext,
  ): unknown
}

export interface ExtensionAPI {
  on(event: string, handler: Handler): unknown
  registerCommand(name: string, options: { handler(args: string, ctx: ExtensionContext): unknown }): void
  registerShortcut(name: string, options: { handler(ctx: ExtensionContext): unknown }): void
  registerTool(tool: ProbeTool): void
}

const STOP_EVENTS = ['agent_settled', 'agent_end', 'turn_end', 'session_stop']

function stringField(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function logStop(eventName: string, event: Record<string, unknown>, turn: number): void {
  const detail = typeof event.main === 'boolean' ? { main: event.main } : undefined
  logLine({ kind: 'stop', event: eventName, turn, sessionId: stringField(event.sessionId), leafId: stringField(event.leafId), detail })
}

function openProbePane(ctx: ExtensionContext): Promise<unknown> {
  logLine({ kind: 'pane', event: 'open' })
  return ctx.ui.custom(
    (_tui, _theme, _keybindings, done) => ({
      render(columns) {
        logLine({ kind: 'pane', event: 'render', detail: { columns } })
        return ['host-probe']
      },
      handleInput(key) {
        logLine({ kind: 'key', event: key })
        if (key === 'a') done('a')
      },
      dispose() {
        logLine({ kind: 'pane', event: 'close' })
      },
    }),
    {
      overlay: true,
      overlayOptions: { anchor: 'right-center', nonCapturing: true },
      onHandle(handle) { handle.focus?.() },
    },
  )
}

export default function hostProbe(pi: ExtensionAPI): void {
  let mode: HoldMode = 'off'
  let turn = 0

  for (const eventName of STOP_EVENTS) {
    pi.on(eventName, (event) => logStop(eventName, event, turn))
  }
  pi.on('session_start', (event) => {
    logLine({ kind: 'session', event: 'start', sessionId: stringField(event.sessionId), leafId: stringField(event.leafId) })
  })
  pi.on('before_agent_start', (event) => {
    if (event.messageType === 'user') turn += 1
  })
  pi.on('tool_call', (event, ctx) => holdCall(
    { toolName: stringField(event.toolName) ?? '', input: event.input },
    mode,
    () => openProbePane(ctx),
  ))
  pi.registerCommand('host-probe', {
    handler(args, ctx) {
      const command = args.trim()
      if (command === 'pane') return openProbePane(ctx)
      if (command === 'hold' || command === 'pass' || command === 'off') mode = command
      return undefined
    },
  })
  pi.registerShortcut('alt+p', {
    handler(ctx) {
      logLine({ kind: 'key', event: 'alt+p' })
      return openProbePane(ctx)
    },
  })
  pi.registerTool({
    name: 'AskUserQuestion',
    label: 'Ask the user a question',
    description: 'Ask the user one question with a list of options, and return the chosen answer.',
    parameters: {
      type: 'object',
      properties: {
        questions: { type: 'array', items: { type: 'object' } },
      },
      additionalProperties: true,
    },
    async execute(_id, params, _signal, _update, ctx) {
      const outcome = await holdCall(
        { toolName: 'AskUserQuestion', input: params },
        mode,
        () => openProbePane(ctx),
      )
      if (!outcome || !('result' in outcome)) return undefined
      return {
        content: [{
          type: 'text',
          text: typeof outcome.result === 'string' ? outcome.result : JSON.stringify(outcome.result) ?? '',
        }],
        details: outcome.result,
      }
    },
  })
}
