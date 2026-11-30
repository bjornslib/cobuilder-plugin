// The cases of the plugin's labels.test.ts, as core tests of answer_labels.ts.
import { expect, test } from 'vitest'
import { needModule } from '../test_support/need_module'

const labels = () => needModule('cards_generation/answer_labels', () => import('./answer_labels'))

// A last agent message in the four labelled parts of the CLAUDE.md of this repo.
const LABELLED = [
  '**FYI**',
  'The reader stores each reading.',
  '',
  '**Summary**',
  'The labels now reach the store.',
  '',
  '## Next steps',
  'Run the tests.',
  '',
  'Decisions and questions:',
  'None.',
].join('\n')
const LABELLED_SUMMARY = 'The labels now reach the store.'
const PLAIN = 'The tests pass, so the change can ship.'

test('answerLabels finds the four labels of a labelled message, in the order they appear', async () => {
  const { answerLabels } = await labels()
  expect(answerLabels(LABELLED)).toEqual(['FYI', 'Summary', 'Next steps', 'Decisions and questions'])
})

test('answerLabels follows the order of appearance, not the order of the list', async () => {
  const { answerLabels } = await labels()
  expect(answerLabels('Summary:\nDone.\n\n**FYI**\nNothing new.')).toEqual(['Summary', 'FYI'])
})

test('answerLabels accepts the bold, heading, and plain forms of a label', async () => {
  const { answerLabels } = await labels()
  for (const form of ['**Summary**', '## Summary', 'Summary:', '**Summary:**', '- **Summary**', '**summary**']) {
    expect(answerLabels(`${form}\nThe reader keeps the labels.`), form).toEqual(['Summary'])
  }
})

test('answerLabels ignores a label word inside a line, and gives an empty list for a plain message', async () => {
  const { answerLabels } = await labels()
  expect(answerLabels('See the Summary part below.')).toEqual([])
  expect(answerLabels(PLAIN)).toEqual([])
})

test('agentSummary gives the Summary text up to the next label, trimmed', async () => {
  const { agentSummary } = await labels()
  const text = '**Summary**\n  The reader keeps the labels.\nIt keeps the digest too.\n\n**Next steps**\nRun the tests.'
  expect(agentSummary(text)).toBe('The reader keeps the labels.\nIt keeps the digest too.')
  expect(agentSummary(LABELLED)).toBe(LABELLED_SUMMARY)
})

test('agentSummary runs to the end when Summary is last, and is undefined without a Summary part', async () => {
  const { agentSummary } = await labels()
  expect(agentSummary('**FYI**\nAll good.\n\nSummary:\nThe end.')).toBe('The end.')
  expect(agentSummary('**FYI**\nAll good.\n\n**Next steps**\nRun it.')).toBeUndefined()
  expect(agentSummary(PLAIN)).toBeUndefined()
})

test('answersOf gives the labels always, and the Summary text only when the message has one', async () => {
  const { answersOf } = await labels()
  expect(answersOf(LABELLED)).toEqual({ labels: ['FYI', 'Summary', 'Next steps', 'Decisions and questions'], agentSummary: LABELLED_SUMMARY })
  expect(answersOf(PLAIN)).toEqual({ labels: [] })
})
