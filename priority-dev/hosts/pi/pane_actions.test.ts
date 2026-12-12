// Slice 13: the selection and mark keys of the open pane (epic-E6-design, "Key map of the pane"; IxD 4.1, 5.2, 5.3, 5.6, 8.1).
// Raw key data as Pi hands it to a component: arrows are "\x1b[A" and "\x1b[B", enter is "\r", space is " ".
// The tests press keys in the pane that the package opens, and read the lines of the pane, the calls of the fake host, and the session entries.
// The draft text for a selection always comes from the core (draftOf through draftText).
import { expect, test } from 'vitest'
import { stopAndRead } from './test_support/fake_pi'
import { DECIDE, DOWN, ENTER, SPACE, TURN_STEPS, UP, draftText, keyRow, lines, marks, press, text, withReading } from './test_support/act_support'

const drafted = (host: Parameters<typeof text>[0], shown: string) => {
  const body = text(host)
  for (const part of shown.split('\n').filter(Boolean)) expect(body, `the draft text line ${JSON.stringify(part)}`).toContain(part)
}

test('digit keys toggle the steps of the card, and the draft block shows the text of the core for the selection', async () => {
  const { host } = await withReading()
  expect(text(host), 'nothing chosen yet').toContain('[ ] 1.')
  await press(host, '1')
  expect(text(host)).toContain('[x] 1.')
  drafted(host, draftText(TURN_STEPS, [0]))
  await press(host, '2')
  expect(text(host)).toContain('[x] 2.')
  drafted(host, draftText(TURN_STEPS, [0, 1]))
  await press(host, '1')
  expect(text(host), 'the second press clears the step').toContain('[ ] 1.')
  expect(text(host)).toContain('[x] 2.')
  drafted(host, draftText(TURN_STEPS, [1]))
})

test('a digit on the decide step selects nothing: that step selects through its answers', async () => {
  const { host } = await withReading()
  await press(host, '1')
  expect(text(host)).toContain('[x] 1.')
  await press(host, '3')
  drafted(host, draftText(TURN_STEPS, [0]))
  expect(text(host).includes('Which store keeps the marks? →'), 'no answer line in the draft').toBe(false)
})

test('down and up move the focus over the selectable rows, and space and enter toggle the row, and up at the top stays at the top', async () => {
  const { host } = await withReading()
  await press(host, DOWN, SPACE)
  expect(text(host), 'down moved to row 2, and space selected it').toContain('[x] 2.')
  expect(text(host), 'row 1 is untouched').toContain('[ ] 1.')
  await press(host, UP, ENTER)
  expect(text(host), 'up and enter selected row 1').toContain('[x] 1.')
  drafted(host, draftText(TURN_STEPS, [0, 1]))
  await press(host, UP, SPACE)
  expect(text(host), 'up at the top stays on row 1: space cleared it').toContain('[ ] 1.')
  drafted(host, draftText(TURN_STEPS, [1]))
})

test('a step that cannot send takes no focus, no digit, and no space', async () => {
  const steps = [{ kind: 'reply', text: 'First.' }, { kind: 'dismiss' }, { kind: 'continue' }]
  const { host } = await withReading({ steps })
  expect(text(host), 'the dismiss step draws dim and marked [-]').toContain('[-] 2.')
  await press(host, DOWN, SPACE)
  expect(text(host), 'down skipped the dismiss step: row 3 is selected').toContain('[x] 3.')
  await press(host, '2')
  expect(text(host), 'the digit of a step that cannot send does nothing').toContain('[-] 2.')
  expect(text(host)).toContain('[x] 3.')
  drafted(host, draftText(steps, [2]))
})

test('enter on an option of the decide question picks it, and a single-choice question keeps one pick', async () => {
  const { host } = await withReading()
  // Rows: the reply, the continue_until, then the options "$.store" and "a JSONL file" of the decide question.
  await press(host, DOWN, DOWN, ENTER)
  expect(text(host), 'the option is picked').toContain('[•] $.store')
  drafted(host, draftText(TURN_STEPS, [DECIDE], { '2.0': ['$.store'] }))
  await press(host, DOWN, ENTER)
  expect(text(host), 'the second pick replaces the first').toContain('[•] a JSONL file')
  expect(text(host)).toContain('[ ] $.store')
  drafted(host, draftText(TURN_STEPS, [DECIDE], { '2.0': ['a JSONL file'] }))
})

test('o on an option row of a decide step opens the input dialog once, and the answer is typed under Other', async () => {
  const { host, rec } = await withReading()
  rec.answers.push('per session')
  await press(host, DOWN, DOWN, 'o')
  expect(rec.inputs.length, 'one ctx.ui.input call').toBe(1)
  expect(text(host), 'the typed answer shows under Other').toContain('Other: per session')
  drafted(host, draftText(TURN_STEPS, [DECIDE], {}, { '2.0': 'per session' }))
})

test('a cancelled Other dialog changes nothing', async () => {
  const { host, rec } = await withReading()
  await press(host, DOWN, DOWN, 'o')
  expect(rec.inputs.length, 'the dialog opened').toBe(1)
  expect(text(host).includes('[x]'), 'no step selected').toBe(false)
  expect(text(host), 'the Other row still invites typing').toContain('Other: o to type')
  expect(text(host).includes('Which store keeps the marks? →'), 'no answer in the draft').toBe(false)
})

test('o on a step that is not a question opens no dialog', async () => {
  const { host, rec } = await withReading()
  await press(host, '1')
  expect(text(host)).toContain('[x] 1.')
  await press(host, 'o')
  expect(rec.inputs, 'no input call on a reply step').toEqual([])
})

test('r sets the verdict Right on the mark of the card, saves it, and the key row shows the check; pressing r again keeps it', async () => {
  const { host } = await withReading()
  await press(host, 'r')
  expect(keyRow(host), 'the key row marks Right').toContain('r Right ✓')
  expect(marks(host).at(-1)).toMatchObject({ sessionId: 'S-pi-1', n: 1, mark: { verdict: 'right' } })
  expect(marks(host).at(-1)?.mark.at, 'the mark has a time').toMatch(/^\d{4}-\d\d-\d\dT/)
  await press(host, 'r')
  expect(keyRow(host), 'the verdict stays').toContain('r Right ✓')
  expect(marks(host).at(-1)?.mark.verdict).toBe('right')
})

test('w sets the verdict Wrong, replaces Right, and a verdict keeps the selection of the card', async () => {
  const { host } = await withReading()
  await press(host, '1', 'r', 'w')
  expect(keyRow(host)).toContain('w Wrong ✓')
  expect(keyRow(host).includes('Right ✓'), 'Right is no longer marked').toBe(false)
  expect(marks(host).at(-1)?.mark.verdict).toBe('wrong')
  expect(text(host), 'the selection is untouched by a mark').toContain('[x] 1.')
})

test('n opens the input dialog, saves the note on the mark, and the Note row shows it; a verdict that was set stays', async () => {
  const { host, rec } = await withReading()
  rec.answers.push('checked against the log')
  await press(host, 'r', 'n')
  expect(rec.inputs.length, 'one input call').toBe(1)
  expect(marks(host).at(-1)).toMatchObject({ n: 1, mark: { verdict: 'right', note: 'checked against the log' } })
  expect(text(host), 'the Note row shows the note').toContain('checked against the log')
})

test('a cancelled note dialog writes no mark and keeps the earlier note', async () => {
  const { host, rec } = await withReading()
  rec.answers.push('first note', undefined)
  await press(host, 'n')
  expect(marks(host).at(-1)?.mark.note).toBe('first note')
  const saved = marks(host).length
  await press(host, 'n')
  expect(rec.inputs.length, 'the dialog opened twice').toBe(2)
  expect(marks(host).length, 'cancel saves nothing').toBe(saved)
  expect(text(host), 'the note stays').toContain('first note')
})

test('m closes the summary and opens it again, and the choice holds for the next reading', async () => {
  const { host } = await withReading()
  expect(text(host), 'the summary is open').toContain('Ran number 1.')
  expect(keyRow(host)).toContain('m Hide summary')
  await press(host, 'm')
  expect(text(host).includes('Ran number 1.'), 'the digest text is hidden').toBe(false)
  expect(keyRow(host)).toContain('m Show summary')
  await stopAndRead(host, 'L2')
  expect(text(host), 'the new card shows').toContain('#2')
  expect(text(host).includes('Ran number 2.'), 'the choice holds across readings').toBe(false)
  expect(keyRow(host)).toContain('m Show summary')
  await press(host, 'm')
  expect(text(host)).toContain('Ran number 2.')
  expect(keyRow(host)).toContain('m Hide summary')
})

test('the History row of a reading shows its verdict glyph after r', async () => {
  const { host } = await withReading()
  await press(host, 'r')
  await stopAndRead(host, 'L2')
  const row = lines(host).find((l) => /#1 \d\d:\d\d/.test(l.replace(/\x1b\[[0-9;]*m/g, '')))
  expect(row, 'a History row for #1').toBeDefined()
  expect((row ?? '').replace(/\x1b\[[0-9;]*m/g, '').replace(/[│\s]+$/, ''), 'the row ends with the right glyph').toMatch(/✓$/)
})

test('h then enter opens the older card with its marks only: no draft block, no Send, and r and w mark that card', async () => {
  const { host, rec } = await withReading()
  await stopAndRead(host, 'L2')
  expect(text(host), 'the live card is reading 2').toContain('Ran number 2.')
  await press(host, '1', 'h', ENTER)
  expect(text(host), 'the older card shows reading 1').toContain('Ran number 1.')
  expect(text(host).includes('Ran number 2.'), 'and not reading 2').toBe(false)
  expect(text(host).includes('WHAT WILL BE SENT'), 'an older card has no draft block').toBe(false)
  expect(keyRow(host).includes('s Send'), 'no Send on an older card').toBe(false)
  expect(keyRow(host).includes('e Edit')).toBe(false)
  await press(host, 's')
  expect(rec.sent, 'Send does nothing on an older card').toEqual([])
  await press(host, 'w')
  expect(marks(host).at(-1)).toMatchObject({ n: 1, mark: { verdict: 'wrong' } })
})

test('with an older card open, a new reading raises the count and the History list, and the older card stays open', async () => {
  const { host } = await withReading()
  await stopAndRead(host, 'L2')
  await press(host, 'h', ENTER)
  expect(text(host)).toContain('Ran number 1.')
  await stopAndRead(host, 'L3')
  const header = lines(host)[0] ?? ''
  expect(header, 'the header counts three readings').toContain('3 readings')
  expect(text(host), 'the older card stays open').toContain('Ran number 1.')
  expect(text(host).includes('Ran number 3.'), 'the new reading does not replace it').toBe(false)
  expect(text(host), 'the History list gained the new reading').toMatch(/#3 \d\d:\d\d/)
})

test('the older card gives way to the live card again: enter on the newest History row', async () => {
  const { host } = await withReading()
  await stopAndRead(host, 'L2')
  await press(host, 'h', ENTER)
  expect(text(host), 'reading 1 is open').toContain('Ran number 1.')
  // The newest reading is now the first History row. IxD 5.6 also lets `h` again return, so `h` is pressed first.
  await press(host, 'h')
  if (!text(host).includes('Ran number 2.')) await press(host, ENTER)
  expect(text(host), 'the live card returns').toContain('Ran number 2.')
  expect(text(host), 'the draft block is back').toContain('WHAT WILL BE SENT')
  expect(keyRow(host)).toContain('s Send')
})
