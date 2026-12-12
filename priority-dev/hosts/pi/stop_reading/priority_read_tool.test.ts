// Slice 14: the `priority_read` tool (epic-E6-design, "Slice 14 detail"; contracts.md, "The `priority_read` tool"; probe-record.md, registerTool).
// The first block drives createPriorityReadTool with injected ports. The second block runs the whole package on a fake Pi and calls the registered tool.
// The third block is the TypeScript half of the cross-check: the constant equals the `toolName` in fixtures/made-up/pi/priority-read-call.jsonl.
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { SESSION_FILE, SETTINGS, load, makeHost, printed, readingAnswer, settle, startPackage } from '../test_support/fake_pi'
import type { ExecCall, Host } from '../test_support/fake_pi'

const FIXTURE = new URL('../../../fixtures/made-up/pi/priority-read-call.jsonl', import.meta.url)
const TOOL_FILE = 'stop_reading/priority_read_tool.ts'

const QUESTION = { question: 'Which store?', header: 'Store', multiSelect: false, options: [{ label: '$.store' }, { label: 'a JSONL file' }] }
const OTHER_FILE = '/home/me/.pi/agent/sessions/S-other.jsonl'
const CURRENT_FILE = '/home/me/.pi/agent/sessions/S-current.jsonl'

type Run = { argv: string[]; init: { cwd: string; env?: Record<string, string>; timeoutMs: number } }
type Tool = { name: string; description: string; parameters: unknown; execute(id: string, params: Record<string, unknown>, signal?: unknown): Promise<any> }

// A tool on injected ports. Every process run, store call, and clock call is recorded.
async function unitTool(o: { stdout?: string; exitCode?: number; stderr?: string; settings?: unknown; file?: string | undefined } = {}) {
  const mod = await load(TOOL_FILE)
  expect(typeof mod.createPriorityReadTool, `${TOOL_FILE} exports createPriorityReadTool`).toBe('function')
  const runs: Run[] = []
  const ops: string[] = []
  const written: unknown[][] = []
  const ports = {
    process: {
      run: async (argv: string[], init: Run['init']) => {
        runs.push({ argv, init })
        return { exitCode: o.exitCode ?? 0, stdout: o.stdout ?? JSON.stringify(printed()), stderr: o.stderr ?? '' }
      },
    },
    store: {
      get: async (k: string) => { ops.push(`get:${k}`); return undefined },
      set: async (k: string) => { ops.push(`set:${k}`) },
      delete: async (k: string) => { ops.push(`delete:${k}`) },
      keys: async () => { ops.push('keys'); return [] },
    },
    clock: { now: () => 1000, every: () => { ops.push('every'); return { cancel: () => undefined } } },
  }
  const tool = mod.createPriorityReadTool({
    ports,
    getSettings: async () => o.settings ?? { ok: true, settings: { ...SETTINGS, llm_api_key: '' } },
    sessionFile: () => ('file' in o ? o.file : CURRENT_FILE),
    writeQuestionFile: async (questions: unknown[]) => { written.push(questions); return '/tmp/priority-q/question.json' },
  }) as Tool
  return { tool, runs, ops, written }
}

const call = (tool: Tool, params: Record<string, unknown> = {}) => tool.execute('call-1', params)

// ---- 1. The tool on injected ports -------------------------------------------------

test('the constant is priority_read, the tool carries it, and the schema is an object with the two parameters', async () => {
  const mod = await load(TOOL_FILE)
  expect(mod.PRIORITY_READ_TOOL).toBe('priority_read')
  const { tool } = await unitTool()
  expect(tool.name).toBe(mod.PRIORITY_READ_TOOL)
  expect(typeof tool.description).toBe('string')
  expect(tool.description.trim().length, 'a description').toBeGreaterThan(0)
  const schema = tool.parameters as { type?: string; properties?: Record<string, { type?: string }> }
  expect(schema.type, 'Pi needs an object schema').toBe('object')
  expect(schema.properties?.session_file?.type).toBe('string')
  expect(schema.properties?.open_question?.type).toBe('array')
})

test('details equals the Reading that the process printed', async () => {
  const reading = printed({ priority: 'P1', status: 'done', needs_human: false, steps: [{ kind: 'continue_until', text: 'Go on.' }] })
  const { tool } = await unitTool({ stdout: JSON.stringify(reading) })
  const result = await call(tool)
  expect(result.details).toEqual(reading)
})

test('content holds one text item: a headline, then the Reading as JSON', async () => {
  const reading = printed({ priority: 'P2', status: 'waiting_answer', needs_human: true, steps: [{ kind: 'reply', text: 'Ship it.' }] })
  const { tool } = await unitTool({ stdout: JSON.stringify(reading) })
  const { content } = await call(tool)
  expect(Array.isArray(content)).toBe(true)
  expect(content.length).toBe(1)
  expect(content[0].type).toBe('text')
  const [summary, json, ...rest] = content[0].text.split('\n')
  expect(summary.trim().length, 'a summary').toBeGreaterThan(0)
  expect(JSON.parse(json), 'the Reading the model sees').toEqual(reading)
  expect(rest).toEqual([])
})

test('an abstain Reading is returned as it was printed: details equals it, the call resolves, and content line 2 parses to it', async () => {
  const reading = printed({ status: null, needs_human: null, priority: null, steps: [], abstain: { reason: 'quote_not_in_brief', detail: 'The quote is not in the brief.' } })
  const { tool } = await unitTool({ stdout: JSON.stringify(reading) })
  const result = await call(tool)
  expect(result.details).toEqual(reading)
  const [, json] = result.content[0].text.split('\n')
  expect(JSON.parse(json)).toEqual(reading)
})

test('no session_file and no current session file is a tool error, and no process runs', async () => {
  const { tool, runs } = await unitTool({ file: undefined })
  await expect(call(tool)).rejects.toThrow(/session file/)
  expect(runs).toEqual([])
})

test('one process run: uv run priority read <current file> in the priority-dev folder, with the program of the settings', async () => {
  const { tool, runs } = await unitTool()
  await call(tool)
  expect(runs.length).toBe(1)
  const run = runs[0] as Run
  expect(run.argv.slice(0, 5)).toEqual(['uv', 'run', 'priority', 'read', CURRENT_FILE])
  expect(run.argv[run.argv.indexOf('--program') + 1]).toBe(SETTINGS.program)
  expect(run.argv, 'no question file without open_question').not.toContain('--open-question')
  expect(run.init.cwd).toBe(SETTINGS.priority_dev_dir)
})

test('a session_file that is given wins over the current session file', async () => {
  const { tool, runs } = await unitTool()
  await call(tool, { session_file: OTHER_FILE })
  expect(runs[0]?.argv.slice(0, 5)).toEqual(['uv', 'run', 'priority', 'read', OTHER_FILE])
})

test('the store and the clock record zero calls, and no question file is written without open_question', async () => {
  const { tool, ops, written } = await unitTool()
  await call(tool)
  expect(ops, 'no store call and no timer').toEqual([])
  expect(written, 'no question file').toEqual([])
})

test('open_question writes the question file once and adds --open-question with its path', async () => {
  const { tool, runs, written } = await unitTool()
  await call(tool, { open_question: [QUESTION] })
  expect(written).toEqual([[QUESTION]])
  const argv = (runs[0] as Run).argv
  expect(argv.slice(0, 5)).toEqual(['uv', 'run', 'priority', 'read', CURRENT_FILE])
  expect(argv[argv.indexOf('--open-question') + 1]).toBe('/tmp/priority-q/question.json')
})

test('a failed process is a tool error with the last stderr line, and gives no Reading', async () => {
  const { tool } = await unitTool({ exitCode: 1, stdout: '', stderr: 'warming up\nread failed: no such session file' })
  const outcome = await call(tool).then((value) => ({ value }), (error: Error) => ({ error }))
  expect('error' in outcome, 'the call rejects').toBe(true)
  expect((outcome as { error: Error }).error.message).toContain('read failed: no such session file')
  expect('value' in outcome).toBe(false)
})

test('output that is not JSON is a tool error, not a Reading', async () => {
  const { tool } = await unitTool({ stdout: 'not json at all' })
  await expect(call(tool)).rejects.toThrow()
})

test('settings that are missing are a tool error with the settings message, and no process runs', async () => {
  const { tool, runs } = await unitTool({ settings: { ok: false, error: 'Set priority_dev_dir and program in ~/.config/cobuilder-priority/settings.json.' } })
  await expect(call(tool)).rejects.toThrow(/priority_dev_dir/)
  expect(runs).toEqual([])
})

// ---- 2. The registered tool on a fake Pi ------------------------------------------------

type Registered = Tool & { label: string; execute(id: string, params: Record<string, unknown>, signal: unknown, update: unknown, ctx: unknown): Promise<any> }

async function started(o: Parameters<typeof makeHost>[0] = {}) {
  const host = await startPackage(o)
  const tool = host.tools.get('priority_read') as Registered | undefined
  expect(tool, 'index.ts registers the priority_read tool').toBeDefined()
  return { host, tool: tool as Registered }
}

const invoke = (tool: Registered, ctx: unknown, params: Record<string, unknown> = {}) => tool.execute('call-1', params, undefined, undefined, ctx)

const counts = (host: Host) => ({
  statuses: host.statuses.length,
  widgets: host.widgets.length,
  notices: host.notices.length,
  selects: host.selects.length,
  overlays: host.overlays.length,
  entries: host.entries.length,
})

test('the package registers priority_read with a label, a description, and an object schema (the Pi registerTool shape)', async () => {
  const { tool } = await started()
  expect(tool.name).toBe('priority_read')
  expect(typeof tool.label).toBe('string')
  expect(tool.label.trim().length).toBeGreaterThan(0)
  expect(typeof tool.description).toBe('string')
  expect(tool.description.trim().length).toBeGreaterThan(0)
  expect((tool.parameters as { type?: string }).type).toBe('object')
})

test('the tool is essential, so OMP keeps it top-level and the call stays a priority_read record the next brief drops', async () => {
  const { tool } = await started()
  expect(tool).toHaveProperty('loadMode', 'essential')
})

test('with the reader switch off, the tool still reads: one uv run priority read of the current session file, and details is the printed Reading', async () => {
  const reading = printed({ priority: 'P1', steps: [{ kind: 'reply', text: 'Ship it.' }] })
  const { host, tool } = await started({ exec: () => readingAnswer({ priority: 'P1', steps: [{ kind: 'reply', text: 'Ship it.' }] }) })
  const result = await invoke(tool, host.ctx)
  expect(host.execCalls.length).toBe(1)
  const exec = host.execCalls[0] as ExecCall
  expect(exec.command).toBe('uv')
  expect(exec.args.slice(0, 4)).toEqual(['run', 'priority', 'read', SESSION_FILE])
  expect(exec.args[exec.args.indexOf('--program') + 1]).toBe(SETTINGS.program)
  expect(exec.options.cwd).toBe(SETTINGS.priority_dev_dir)
  expect(result.details).toEqual(reading)
  expect(result.content.length).toBe(1)
  expect(result.content[0].type).toBe('text')
  expect(JSON.parse(result.content[0].text.split('\n')[1])).toEqual(reading)
})

test('with no session_file the file is ctx.sessionManager.getSessionFile(), and a given session_file wins', async () => {
  const { host, tool } = await started()
  const ctx = { ...host.ctx, sessionManager: { ...host.ctx.sessionManager, getSessionFile: () => CURRENT_FILE } }
  await invoke(tool, ctx)
  await invoke(tool, ctx, { session_file: OTHER_FILE })
  expect(host.execCalls.map((c) => c.args[3])).toEqual([CURRENT_FILE, OTHER_FILE])
})

test('the call touches no ui, no pane, no status line, and no entry', async () => {
  const { host, tool } = await started()
  const before = counts(host)
  await invoke(tool, host.ctx)
  await settle()
  expect(counts(host)).toEqual(before)
  expect(host.entriesOf('priority.reading'), 'the tool saves no reading').toEqual([])
  expect(host.overlays, 'no pane').toEqual([])
})

test('with the reader switch on, the call leaves the queue, the store, the pane, and the status line alone', async () => {
  const { host, tool } = await started()
  await host.runCommand('priority-on')
  await settle()
  const before = counts(host)
  const execBefore = host.execCalls.length
  await invoke(tool, host.ctx)
  await settle()
  expect(host.execCalls.length - execBefore, 'one process call, no queued reading').toBe(1)
  expect(counts(host)).toEqual(before)
  expect(host.entriesOf('priority.reading')).toEqual([])
})

test('open_question writes a question file that holds the questions, and the process gets --open-question with its path', async () => {
  let argv: string[] = []
  let filed: unknown
  let existed = false
  const { host, tool } = await started({
    exec: (c) => {
      argv = c.args
      const path = c.args[c.args.indexOf('--open-question') + 1]
      if (path) {
        existed = true
        filed = JSON.parse(readFileSync(path, 'utf8'))
      }
      return readingAnswer({ stop_kind: 'question' })
    },
  })
  await invoke(tool, host.ctx, { open_question: [QUESTION] })
  expect(argv.slice(0, 4)).toEqual(['run', 'priority', 'read', SESSION_FILE])
  expect(argv).toContain('--open-question')
  expect(existed, 'the file exists while the process runs').toBe(true)
  expect(filed).toEqual([QUESTION])
})

test('a failed process (exit 1 and a stderr line) is a tool error with that line, and the call writes no entry', async () => {
  const { host, tool } = await started({ exec: () => ({ stdout: '', stderr: 'noise\nread failed: no such session file', code: 1 }) })
  const outcome = await invoke(tool, host.ctx).then((value: unknown) => ({ value }), (error: Error) => ({ error }))
  expect('error' in outcome, 'the call rejects').toBe(true)
  expect((outcome as { error: Error }).error.message).toContain('read failed: no such session file')
  expect(host.entries).toEqual([])
})

test('settings that are missing are a tool error, and no process runs', async () => {
  const host = await startPackage({}, null)
  const tool = host.tools.get('priority_read') as Registered | undefined
  expect(tool, 'index.ts registers the priority_read tool').toBeDefined()
  await expect(invoke(tool as Registered, host.ctx)).rejects.toThrow(/priority_dev_dir/)
  expect(host.execCalls).toEqual([])
})

// ---- 3. The cross-check with the Python adapter ----------------------------------------

test('PRIORITY_READ_TOOL equals the toolName of the call and of the result in priority-read-call.jsonl', async () => {
  const mod = await load(TOOL_FILE)
  const lines = readFileSync(FIXTURE, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l))
  const messages = lines.filter((l) => l.type === 'message').map((l) => l.message)
  const calls = messages.filter((m) => m.role === 'assistant').flatMap((m) => m.content).filter((b: any) => b.type === 'toolCall')
  const results = messages.filter((m) => m.role === 'toolResult')
  const read = calls.filter((c: any) => c.name === mod.PRIORITY_READ_TOOL)
  expect(read.length, 'the fixture holds one call named by the constant').toBe(1)
  const answers = results.filter((m) => m.toolName === mod.PRIORITY_READ_TOOL)
  expect(answers.length, 'the fixture holds one result named by the constant').toBe(1)
  expect(answers[0].toolCallId).toBe(read[0].id)
})
