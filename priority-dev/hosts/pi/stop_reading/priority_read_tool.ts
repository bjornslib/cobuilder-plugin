// The `priority_read` tool: an agent in a Pi or OMP session calls it and gets one Reading as JSON (epic-E6-design, "Slice 14 detail").
// It runs `priority read` through the process port and nothing else. It never touches the queue, the store, the status line, or the pane,
// and it works with the reader switch off. The next brief leaves the call out: the Python adapter drops this name (from_pi.DROPPED_TOOL).
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Ports } from '../core/host_ports'
import type { Question, Reading } from '../core/cards_generation/reading'
import { runPriority } from '../core/queue_reader/priority_process'
import type { SettingsResult } from '../reader_pane/reader_settings'

export const PRIORITY_READ_TOOL = 'priority_read'

export type PriorityReadParams = { session_file?: string; open_question?: Question[] }
// `details` is the JSON that `priority read` printed, as it came.
export type PriorityReadResult = { content: [{ type: 'text'; text: string }]; details: Reading }

const DESCRIPTION =
  'Read this coding session with the priority reader. Returns the priority, the status, and the next steps of the newest stop as one Reading. ' +
  'Pass session_file to read another session file. Pass open_question to read a stop that holds those open questions.'

const PARAMETERS = {
  type: 'object',
  properties: {
    session_file: { type: 'string', description: 'The session file to read. The current session when absent.' },
    open_question: {
      type: 'array',
      description: 'The questions of an AskUserQuestion call that the session holds open.',
      items: {
        type: 'object',
        properties: {
          question: { type: 'string' },
          header: { type: 'string' },
          multiSelect: { type: 'boolean' },
          options: {
            type: 'array',
            items: { type: 'object', properties: { label: { type: 'string' }, description: { type: 'string' } }, required: ['label'] },
          },
        },
        required: ['question', 'options'],
      },
    },
  },
}

type Deps = {
  ports: Ports
  getSettings(): Promise<SettingsResult>
  sessionFile(): string | undefined
  writeQuestionFile(questions: Question[]): Promise<string>
}

// The model sees only `content`: a headline, then the whole Reading as JSON, the same Reading that a pane shows.
function summaryOf(r: Partial<Reading>): string {
  const facts = [r.priority, r.status, r.needs_human ? 'needs a human' : undefined].filter(Boolean)
  const steps = Array.isArray(r.steps) ? r.steps.length : 0
  return `Priority reading: ${facts.join(', ') || 'no result'}; ${steps} next ${steps === 1 ? 'step' : 'steps'}.`
}

export function createPriorityReadTool(d: Deps) {
  return {
    name: PRIORITY_READ_TOOL,
    description: DESCRIPTION,
    parameters: PARAMETERS as unknown,
    async execute(_toolCallId: string, params: PriorityReadParams, _signal?: AbortSignal): Promise<PriorityReadResult> {
      const found = await d.getSettings()
      if (!found.ok) throw new Error(found.error)
      const file = params.session_file ?? d.sessionFile()
      if (!file) throw new Error('This session has no session file to read. Pass session_file.')
      const questions = params.open_question
      const question = questions ? ['--open-question', await d.writeQuestionFile(questions)] : []
      const program = found.settings.program ? ['--program', found.settings.program] : []
      const details = (await runPriority(d.ports.process, found.settings, ['read', file, ...program, ...question])) as Reading
      return { content: [{ type: 'text', text: `${summaryOf(details)}\n${JSON.stringify(details)}` }], details }
    },
  }
}

// The question file lives in a folder of its own under the system temp folder.
export async function writeQuestionFile(questions: Question[]): Promise<string> {
  const file = join(await mkdtemp(join(tmpdir(), 'priority-q-')), 'question.json')
  await writeFile(file, JSON.stringify(questions))
  return file
}
