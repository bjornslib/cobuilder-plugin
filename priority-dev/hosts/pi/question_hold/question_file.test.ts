// Slice 15: question_file.ts turns the `questions[]` of an AskUserQuestion call into the open-question file of `priority read --open-question`
// (epic-E7-design, "Types & Signatures", "hosts/pi/question_file.ts"; 03-program-design, "Pi question hold").
import { expect, test } from 'vitest'
import { load } from '../test_support/fake_pi'
import { ASK_ID, QS } from '../test_support/question_support'

type Module = {
  questionsOf(input: unknown): unknown[] | null
  writeQuestionFile(fs: { write(path: string, text: string): Promise<void> }, devDir: string, toolUseId: string, questions: unknown[]): Promise<string>
}

async function file(): Promise<Module> {
  const mod = await load('question_hold/question_file.ts')
  for (const name of ['questionsOf', 'writeQuestionFile']) expect(typeof mod[name], `question_file.ts exports ${name}`).toBe('function')
  return mod as Module
}

function recordingFs() {
  const writes: { path: string; text: string }[] = []
  return { writes, fs: { write: async (path: string, text: string) => { writes.push({ path, text }) } } }
}

test('questionsOf gives the questions[] of the input as they are', async () => {
  const { questionsOf } = await file()
  expect(questionsOf({ questions: QS })).toEqual(QS)
})

test('an input with no questions[] gives null: no card, no file, no reading', async () => {
  const { questionsOf } = await file()
  expect(questionsOf({})).toBeNull()
  expect(questionsOf({ html: '<form><input name="a"></form>' })).toBeNull()
  expect(questionsOf({ questions: 'which store?' }), 'a questions field that is no list').toBeNull()
  expect(questionsOf(undefined)).toBeNull()
  expect(questionsOf(null)).toBeNull()
})

test('questionsOf keeps the questions[] of an input that also holds other fields', async () => {
  const { questionsOf } = await file()
  expect(questionsOf({ questions: QS, html: '<form></form>' })).toEqual(QS)
})

test('the file holds the questions as JSON and its path ends reports/logs/live/ask/<id>.questions.json under the priority-dev folder', async () => {
  const { writeQuestionFile } = await file()
  const { fs, writes } = recordingFs()
  const path = await writeQuestionFile(fs, '/work/priority-dev', ASK_ID, QS)
  expect(writes.length, 'one write').toBe(1)
  expect(writes[0]?.path).toBe(path)
  expect(path).toBe(`/work/priority-dev/reports/logs/live/ask/${ASK_ID}.questions.json`)
  expect(JSON.parse(writes[0]?.text ?? 'null'), 'the text is the questions as a JSON list').toEqual(QS)
})

test('a priority-dev folder with a trailing slash gives the same path', async () => {
  const { writeQuestionFile } = await file()
  const { fs } = recordingFs()
  const path = await writeQuestionFile(fs, '/work/priority-dev/', ASK_ID, QS)
  expect(path).toBe(`/work/priority-dev/reports/logs/live/ask/${ASK_ID}.questions.json`)
})

test('two calls write two files, one for each call id', async () => {
  const { writeQuestionFile } = await file()
  const { fs, writes } = recordingFs()
  const a = await writeQuestionFile(fs, '/work/priority-dev', 'toolu_A', QS)
  const b = await writeQuestionFile(fs, '/work/priority-dev', 'toolu_B', QS.slice(0, 1))
  expect(a).not.toBe(b)
  expect(writes.map((w) => w.path)).toEqual([a, b])
})
