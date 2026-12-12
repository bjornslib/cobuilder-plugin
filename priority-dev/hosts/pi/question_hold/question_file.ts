// The open-question file of a held AskUserQuestion call: `priority read --open-question` reads it (epic-E7-design, "Types & Signatures").
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { Question } from '../core/cards_generation/reading'

// The questions[] of a call's input, or null when the input has none (an HTML-only call).
export function questionsOf(input: unknown): Question[] | null {
  const questions = (input as { questions?: unknown } | null | undefined)?.questions
  return Array.isArray(questions) ? (questions as Question[]) : null
}

export type FileWriter = { write(path: string, text: string): Promise<void> }

// Writes the file and its folders on disk.
export const diskWriter: FileWriter = {
  async write(path, text) {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, text)
  },
}

// <priority_dev_dir>/reports/logs/live/ask/<toolUseId>.questions.json
export async function writeQuestionFile(fs: FileWriter, devDir: string, toolUseId: string, questions: Question[]): Promise<string> {
  const path = `${devDir.replace(/\/+$/, '')}/reports/logs/live/ask/${toolUseId}.questions.json`
  await fs.write(path, JSON.stringify(questions))
  return path
}
