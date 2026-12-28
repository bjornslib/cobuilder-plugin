// The AskUserQuestion tool as Pi registers it: its name, its schema, and the call that goes to the question hold.
import type { ExtensionContext } from '@earendil-works/pi-coding-agent'
import { ASK_TOOL } from './question_hold'
import type { AskParams, QuestionHold } from './question_hold'

const DESCRIPTION = 'Ask the user one to four questions, each with options to pick from, and wait for the answers.'

// The shape of one question. The priority_read tool takes the same one.
export const QUESTION_ITEM_SCHEMA = {
  type: 'object',
  properties: {
    question: { type: 'string' },
    header: { type: 'string' },
    multiSelect: { type: 'boolean' },
    options: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, description: { type: 'string' } }, required: ['label'] } },
  },
  required: ['question', 'options'],
}

const QUESTIONS_SCHEMA = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      description: 'The questions to ask, each with its options.',
      items: QUESTION_ITEM_SCHEMA,
    },
  },
  required: ['questions'],
}

// The tool as Pi registers it. The label is the one that Pi lists.
export function questionTool(hold: QuestionHold) {
  return {
    name: ASK_TOOL,
    label: 'Ask the user a question',
    description: DESCRIPTION,
    parameters: QUESTIONS_SCHEMA,
    execute: (id: string, params: AskParams, signal: AbortSignal | undefined, _update: unknown, ctx: ExtensionContext) => hold.execute(id, params, signal, ctx),
  }
}
