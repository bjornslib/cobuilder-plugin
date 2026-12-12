// Slice 15: paneLines draws the question card of a held call, from questionView, in place of the live card (epic-E7-design, "Slice 15 detail";
// IxD 3.3, 6.2; ui-spec QuestionCard). `model.held` is the held call (E6 design, PaneModel). The cases sit in their own file because
// reader_pane.test.ts belongs to slice 12 and slice 15 may not change an earlier slice's test file.
// Expected rows come from questionView of the core, and the golden `question-stop` file gives the reading that fills in under the card.
import { expect, test } from 'vitest'
import { load } from '../test_support/fake_pi'
import { STATE, emptyModel, flat, goldens, indexOfLine, inner, modelOf, plain, reading } from '../test_support/pane_support'
import { QS, expectRows, heldCore, heldOf } from '../test_support/question_support'

type PaneLines = (model: unknown, state: unknown, width: number) => string[]

async function paneLines(): Promise<PaneLines> {
  const mod = await load('reader_pane/reader_pane.ts')
  expect(typeof mod.paneLines, 'reader_pane.ts exports paneLines as a function').toBe('function')
  return mod.paneLines as PaneLines
}

const golden = () => {
  const g = goldens().find((x) => x.name === 'question-stop')
  if (!g) throw new Error('the golden file question-stop exists')
  return g
}

const goldenHeld = (over: Record<string, unknown> = {}) => heldOf(golden().reading.questions, { toolUseId: golden().reading.toolUseId, ...over })

// The raw line that holds a key, with the colour codes still in. A dim key is wrapped in the dim code.
const rawOf = (lines: string[], needle: string) => lines.find((l) => plain(l).includes(needle)) ?? ''
const isDim = (lines: string[], needle: string) => rawOf(lines, needle).includes(`\x1b[2m${needle}`)

// The reading of the held call, with a digest, as the queue saves it when it lands.
const ownReading = (n = 1) => ({ ...golden().reading, n, digest: { ran: 'The agent asked about the database.', result: 'It waits for the answer.', open_items: [] }, brief: 'digest-current' })

test('a held call with no reading draws the question card: the rows of questionView, and no empty-pane hint', async () => {
  const core = await heldCore()
  const held = heldOf()
  const lines = (await paneLines())(emptyModel({ held }), STATE, 60)
  expectRows(lines, core.questionView(held))
  expect(flat(lines)).not.toContain('No reading yet')
})

test('the golden question reading, held: the card holds the question, its header chip, and its options with their descriptions', async () => {
  const core = await heldCore()
  const held = goldenHeld()
  const lines = (await paneLines())(modelOf(golden(), { held, readings: [], marks: {} }), STATE, 60)
  expectRows(lines, core.questionView(held))
  expect(flat(lines)).toContain('1. Which database?')
})

test('picks change the markers: [•] on a single choice and [x] on a multi choice, and the card follows questionView', async () => {
  const core = await heldCore()
  const held = core.heldAfter(core.heldAfter(core.heldAfter(heldOf(), { kind: 'pick', i: 0, label: 'JSONL file' }), { kind: 'pick', i: 1, label: 'Unit' }), { kind: 'pick', i: 1, label: 'Lint' })
  const lines = (await paneLines())(emptyModel({ held }), STATE, 60)
  expectRows(lines, core.questionView(held))
  const text = flat(lines)
  expect(text).toContain('[•] JSONL file')
  expect(text).toContain('[x] Unit')
  expect(text).toContain('[x] Lint')
  expect(text).toContain('[ ] E2E')
})

test('typed Other text shows in the Other row of its question', async () => {
  const core = await heldCore()
  const held = core.heldAfter(heldOf(), { kind: 'other', i: 0, text: 'Redis' })
  const lines = (await paneLines())(emptyModel({ held }), STATE, 60)
  expectRows(lines, core.questionView(held))
  expect(flat(lines)).toContain('Other: Redis')
})

test('the draft block shows Provide your response with nothing picked, then one line for each answered question and its source, lit when all are answered', async () => {
  const core = await heldCore()
  const lines0 = (await paneLines())(emptyModel({ held: heldOf() }), STATE, 60)
  const block0 = indexOfLine(lines0, 'WHAT WILL BE SENT')
  expect(block0, 'the draft block draws').toBeGreaterThan(-1)
  expect(flat(lines0.slice(block0)), 'nothing picked').toContain('Provide your response')

  const half = core.heldAfter(heldOf(), { kind: 'pick', i: 0, label: 'session file' })
  const linesHalf = (await paneLines())(emptyModel({ held: half }), STATE, 60)
  const viewHalf = core.questionView(half)
  expect(flat(linesHalf.slice(indexOfLine(linesHalf, 'WHAT WILL BE SENT')))).toContain(viewHalf.draft.text)
  expect(flat(linesHalf), 'the source footer').toContain(viewHalf.draft.source)
  expect(viewHalf.draft.lit).toBe(false)

  const all = core.heldAfter(half, { kind: 'pick', i: 1, label: 'Unit' })
  const linesAll = (await paneLines())(emptyModel({ held: all }), STATE, 60)
  const viewAll = core.questionView(all)
  for (const part of viewAll.draft.text.split('\n')) expect(flat(linesAll.slice(indexOfLine(linesAll, 'WHAT WILL BE SENT')))).toContain(part)
  expect(flat(linesAll)).toContain(viewAll.draft.source)
  // Lit and unlit draw alike in text and differ in colour: the unlit title row is dim, the lit one is not.
  const title = (lines: string[]) => lines.find((l) => plain(l).includes('WHAT WILL BE SENT')) ?? ''
  expect(title(linesHalf), 'an unlit draft block is dim').toContain('\x1b[2m')
  expect(title(linesAll), 'a lit draft block is not dim').not.toContain('\x1b[2m')
})

test('the notice of the held call shows in the draft block', async () => {
  const core = await heldCore()
  const held = core.heldAfter(heldOf(), { kind: 'notice', text: 'Answer each question first' })
  const lines = (await paneLines())(emptyModel({ held }), STATE, 60)
  expect(flat(lines)).toContain(core.questionView(held).notice)
  const without = (await paneLines())(emptyModel({ held: heldOf() }), STATE, 60)
  expect(flat(without), 'no notice with none set').not.toContain('Answer each question first')
})

test('Send is dim until every question has an answer, Decline is never dim, and Edit is always dim', async () => {
  const core = await heldCore()
  const fresh = (await paneLines())(emptyModel({ held: heldOf() }), STATE, 60)
  expect(flat(fresh), 'the keys of the card').toContain('s Send')
  expect(isDim(fresh, 's Send'), 'Send is dim with no answer').toBe(true)
  expect(isDim(fresh, 'e Edit'), 'Edit is dim').toBe(true)
  const decline = core.questionView(heldOf()).keys[1]
  expect(flat(fresh)).toContain(`d ${decline.label}`)
  expect(isDim(fresh, `d ${decline.label}`), 'Decline is never dim').toBe(false)

  const answered = core.heldAfter(core.heldAfter(heldOf(), { kind: 'pick', i: 0, label: 'session file' }), { kind: 'pick', i: 1, label: 'Unit' })
  const ready = (await paneLines())(emptyModel({ held: answered }), STATE, 60)
  expect(isDim(ready, 's Send'), 'Send is lit when every question is answered').toBe(false)
  expect(isDim(ready, 'e Edit'), 'Edit stays dim on a question card').toBe(true)
})

test('with the focus on the pane, the cursor rests on the first option of question 1, and a focused row of 1 moves it to the second option', async () => {
  const focused = { ...STATE, focused: true }
  const first = (await paneLines())(emptyModel({ held: heldOf() }), focused, 60).map(inner)
  expect(first.filter((l) => l.startsWith('› ')), 'one focused row').toHaveLength(1)
  expect(first.find((l) => l.startsWith('› '))).toMatch(/^› \[ \] session file/)
  const second = (await paneLines())(emptyModel({ held: heldOf() }), { ...focused, focusedRow: 1 }, 60).map(inner)
  expect(second.find((l) => l.startsWith('› '))).toMatch(/^› \[ \] JSONL file/)
  const unfocused = (await paneLines())(emptyModel({ held: heldOf() }), STATE, 60).map(inner)
  expect(unfocused.some((l) => l.startsWith('› ')), 'no cursor in an unfocused pane').toBe(false)
})

test('the header shows ready, not running, while the reading of a held call runs', async () => {
  const lines = (await paneLines())(emptyModel({ held: heldOf(), running: true, frame: 3 }), STATE, 60)
  const header = inner(lines[0] ?? '')
  expect(header).toContain('ready')
  expect(header).not.toContain('running')
  const turnEnd = (await paneLines())(emptyModel({ running: true, frame: 3 }), STATE, 60)
  expect(inner(turnEnd[0] ?? ''), 'a turn-end reading still shows running').toContain('running')
  expect(inner(turnEnd[0] ?? '')).not.toContain('ready')
})

test('no stale row shows for the reading of a held call, and the earlier reading stays in the History', async () => {
  const model = emptyModel({ held: heldOf(), readings: [reading(1)], running: true, stale: true, nextN: 2, act: { n: 1, steps: [], picks: {}, other: {}, summaryClosed: false, open: null, notice: '' } })
  const text = flat((await paneLines())(model, STATE, 60))
  expect(text).not.toMatch(/Reading stop #/)
  expect(text, 'the History label').toMatch(/(^| )History( |$)/)
  expect(text).toMatch(/#1 \d\d:\d\d/)
})

test('the reading of the held call fills in under the card: its summary comes after the question rows, and its steps draw no live card', async () => {
  const core = await heldCore()
  const held = goldenHeld()
  const r = ownReading(4)
  const lines = (await paneLines())(modelOf(golden(), { held, readings: [r], marks: {} }), STATE, 60)
  const text = flat(lines)
  expect(text).toContain(r.digest.ran)
  expect(text).toContain(r.digest.result)
  expect(text.indexOf('1. Which database?'), 'the summary sits under the card').toBeLessThan(text.indexOf(r.digest.ran))
  expectRows(lines, core.questionView(held))
  expect(text, 'the card replaces the live card: no proposed steps').not.toContain('Proposed steps')
  const stepText = golden().expected.card.steps[0].text as string
  expect(text, 'the step of the reading draws no row').not.toContain(`1. ${stepText}`)
  expect(text.match(/WHAT WILL BE SENT/g)?.length, 'one draft block, the one of the card').toBe(1)
})

test('a reading that has a different call id does not fill in under the card', async () => {
  const other = reading(1, { digest: { ran: 'Ran the earlier stop.', result: 'Earlier result.', open_items: [] } })
  const text = flat((await paneLines())(emptyModel({ held: heldOf(), readings: [other] }), STATE, 60))
  expect(text, 'the earlier reading is in the History only').not.toContain('Ran the earlier stop.')
  expect(text).toMatch(/#1 \d\d:\d\d/)
})

test('the picks stay as they are when the reading of the call arrives', async () => {
  const core = await heldCore()
  const held = core.heldAfter(goldenHeld(), { kind: 'pick', i: 0, label: 'SQLite' })
  const before = (await paneLines())(modelOf(golden(), { held, readings: [], marks: {} }), STATE, 60)
  const after = (await paneLines())(modelOf(golden(), { held, readings: [ownReading(4)], marks: {} }), STATE, 60)
  expectRows(before, core.questionView(held))
  expectRows(after, core.questionView(held))
  expect(flat(after)).toContain('[•] SQLite')
  expect(flat(after)).toContain('[ ] Postgres')
})

test('with no held call the pane draws the live card as before: no question card', async () => {
  const lines = (await paneLines())(modelOf(golden(), { held: null }), STATE, 60)
  expect(flat(lines)).toContain('Proposed steps')
  expect(flat(lines)).not.toContain(`1. ${QS[0]?.question}`)
})
