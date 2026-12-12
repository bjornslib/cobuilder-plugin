// Slice 12: paneLines(model, state, width) is the pure drawing of the reader pane (epic-E6-design, "Types & Signatures"; IxD 3.1, 6.1).
// The expected rows come from the golden readings of the core (expected.card), so a card has the same text as in Claude Code.
// Values are asserted, not the layout: a text may wrap or sit in a box, so a text is found in the lines with their borders cut.
import { expect, test } from 'vitest'
import { load } from '../test_support/fake_pi'
import { FRAMES, STATE, emptyModel, flat, goldens, indexOfLine, inner, modelOf, plain, reading, width } from '../test_support/pane_support'
import type { GoldenCase } from '../test_support/pane_support'

type PaneLines = (model: unknown, state: unknown, width: number) => string[]

async function paneLines(): Promise<PaneLines> {
  const mod = await load('reader_pane/reader_pane.ts')
  expect(typeof mod.paneLines, 'reader_pane.ts exports paneLines as a function').toBe('function')
  return mod.paneLines as PaneLines
}

const isDecide = (step: Record<string, any>) => step?.detail?.role === 'decide'

for (const g of goldens()) {
  test(`golden ${g.name}: the lines hold the header, the key row, and the rows of expected.card in order, none wider than 60`, async () => {
    const lines = (await paneLines())(modelOf(g), STATE, 60)
    const card = g.expected.card
    expect(Array.isArray(lines) && lines.every((l) => typeof l === 'string'), 'paneLines gives an array of strings').toBe(true)
    expect(lines.filter((l) => width(l) > 60), 'lines wider than 60 columns').toEqual([])

    expect(inner(lines[0] ?? ''), 'the first row is the header').toContain('Priority reader')
    expect(inner(lines[0] ?? ''), 'the header shows the switch on').toContain('● on')
    expect(inner(lines[0] ?? ''), 'the header counts the readings').toContain('1 reading')
    for (const key of card.keys as { key: string; label: string }[]) expect(inner(lines[1] ?? ''), `the key row holds ${key.key} ${key.label}`).toContain(`${key.key} ${key.label}`)

    const title = lines.findIndex((l, i) => i > 1 && new RegExp(`#${card.n} \\d\\d:\\d\\d`).test(inner(l)))
    expect(title, `a title row with #${card.n} and a time`).toBeGreaterThan(1)
    const text = flat(lines.slice(title))
    if (card.head.priority) expect(text, 'the priority name').toContain(card.head.priority)
    // A long status may wrap, so the first words are enough here. The test of full width below holds the whole text.
    expect(text, 'the status text').toContain(String(card.head.status).slice(0, 24))
    expect(text.includes('needs you'), 'the needs you mark').toBe(card.head.needsYou)
    expect(flat(lines).includes('score unproven'), 'the score unproven tag').toBe(card.head.scoreTag === 'score unproven')

    let at = title
    for (const step of card.steps as { i: number; no: number | null; text: string; selected: boolean; sendable: boolean }[]) {
      if (step.no === null) {
        expect(flat(lines).includes(step.text), `step ${step.i} is a notify step and draws no row`).toBe(false)
        continue
      }
      const row = indexOfLine(lines, `${step.no}. ${step.text}`, at)
      expect(row, `step ${step.i} row, after the one before`).toBeGreaterThanOrEqual(at)
      at = row
      if (!isDecide((g.reading.result?.steps ?? [])[step.i])) {
        expect(inner(lines[row] ?? ''), `step ${step.i} selection marker`).toMatch(step.sendable ? (step.selected ? /^\[x\] / : /^\[ \] /) : /^\[-\] /)
      }
    }

    if (card.digest && !g.act.summaryClosed) {
      expect(text.includes(card.digest.ran) || flat(lines).includes(card.digest.ran), 'the digest ran line').toBe(true)
      expect(flat(lines), 'the digest result line').toContain(card.digest.result)
      expect(flat(lines).indexOf(card.digest.ran), 'the agent summary sits above the title row').toBeLessThan(flat(lines).indexOf(`#${card.n} `))
    }
    for (const item of card.digest?.openItems ?? []) {
      expect(indexOfLine(lines, `· ${item}`), `open item ${item}`).toBeGreaterThan(title)
      const decide = (card.steps as { i: number; no: number | null }[]).find((s) => isDecide((g.reading.result?.steps ?? [])[s.i]))
      if (decide) expect(indexOfLine(lines, `· ${item}`), 'open items sit above the first decide step').toBeLessThan(indexOfLine(lines, `${decide.no}. `, title))
    }

    const block = indexOfLine(lines, 'WHAT WILL BE SENT')
    if (card.draft) {
      expect(block, 'the draft block draws').toBeGreaterThan(title)
      const shown = flat(lines.slice(block))
      if (!card.draft.text) expect(shown, 'nothing chosen').toContain('Provide your response')
      for (const part of card.draft.text.split('\n').filter(Boolean)) expect(shown, 'the draft text line').toContain(part)
    } else expect(block, 'no draft block').toBe(-1)
    expect(flat(lines), 'a single reading has no History label').not.toMatch(/(^| )History( |$)/)
    expect(indexOfLine(lines, 'Note:'), 'the note row').toBeGreaterThan(title)
    if (g.mark?.note) expect(flat(lines), 'the note text').toContain(g.mark.note)
  })

  test(`golden ${g.name}: at width 100 the whole status text is in the pane`, async () => {
    const lines = (await paneLines())(modelOf(g), STATE, 100)
    expect(lines.filter((l) => width(l) > 100)).toEqual([])
    expect(flat(lines)).toContain(String(g.expected.card.head.status))
  })
}

test('a closed summary draws no digest text, and the key row offers to show it', async () => {
  const g = goldens().find((c) => c.name === 'turn-end') as GoldenCase
  const lines = (await paneLines())(modelOf(g, { act: { ...g.act, summaryClosed: true } }), STATE, 60)
  expect(flat(lines).includes(g.reading.digest.ran)).toBe(false)
  expect(inner(lines[1] ?? '')).toContain('m Show summary')
})

test('the off state draws the header with off and the command that turns the reader on', async () => {
  const lines = (await paneLines())(emptyModel({ on: false }), STATE, 60)
  expect(inner(lines[0] ?? '')).toContain('○ off')
  expect(flat(lines)).toContain('/priority-on')
  expect(flat(lines).includes('● on')).toBe(false)
})

test('the empty state draws on with 0 readings and no step row', async () => {
  const lines = (await paneLines())(emptyModel(), STATE, 60)
  expect(inner(lines[0] ?? '')).toContain('● on')
  expect(inner(lines[0] ?? '')).toContain('0 readings')
  expect(lines.some((l) => /\[[ x-]\] \d+\./.test(plain(l)))).toBe(false)
  expect(lines.filter((l) => width(l) > 60)).toEqual([])
})

test('a running first reading draws the indicator frame of the model and the word running in the header', async () => {
  const draw = await paneLines()
  for (const frame of [0, 3, 12]) {
    const header = inner(draw(emptyModel({ running: true, frame }), STATE, 60)[0] ?? '')
    expect(header, `frame ${frame}`).toContain(FRAMES[frame % FRAMES.length] as string)
    expect(header.toLowerCase()).toContain('running')
  }
  const idle = inner(draw(emptyModel(), STATE, 60)[0] ?? '')
  expect(FRAMES.some((f) => idle.includes(f)), 'no indicator while nothing runs').toBe(false)
  expect(flat(draw(emptyModel({ running: true }), STATE, 60)).includes('#1'), 'a first reading has no stale row').toBe(false)
})

test('a stale pane draws the stale row with the next number, and the card draws dim', async () => {
  const draw = await paneLines()
  const g = goldens().find((c) => c.name === 'turn-end') as GoldenCase
  const fresh = draw(modelOf(g, { nextN: 99 }), STATE, 60)
  const stale = draw(modelOf(g, { nextN: 99, stale: true, running: true }), STATE, 60)
  expect(flat(fresh).includes('#99'), 'a fresh pane has no stale row').toBe(false)
  expect(flat(stale), 'the stale row names the next reading').toContain('#99')
  // The header differs by design (the indicator), so the comparison starts at the key row.
  const body = stale.slice(1).filter((l) => !inner(l).includes('#99'))
  expect(body.map(plain), 'the stale card has the same text as the fresh one').toEqual(fresh.slice(1).map(plain))
  expect(body.join('\n'), 'the stale card draws with ANSI styling that the fresh card lacks').not.toBe(fresh.slice(1).join('\n'))
  expect(inner(stale[1] ?? ''), 'the key row stays').toContain('r Right')
})

test('the score unproven tag shows only when score_holds is false', async () => {
  const draw = await paneLines()
  const g = goldens().find((c) => c.name === 'turn-end') as GoldenCase
  for (const [holds, shown] of [[false, true], [true, false], [undefined, false]] as const) {
    const r = { ...g.reading, score_holds: holds }
    expect(flat(draw(modelOf(g, { readings: [r] }), STATE, 60)).includes('score unproven'), `score_holds ${String(holds)}`).toBe(shown)
  }
})

test('older readings draw as History rows with their verdict glyph, and the header counts every reading', async () => {
  const g = goldens().find((c) => c.name === 'turn-end') as GoldenCase
  const readings = [reading(1), reading(2), reading(3)]
  const marks = { 1: { verdict: 'right', note: '', at: '2026-11-20T01:00:00.000Z' }, 2: { verdict: 'wrong', note: '', at: '2026-11-20T02:00:00.000Z' } }
  const lines = (await paneLines())(modelOf(g, { readings, marks, act: { ...g.act, n: 3, steps: [] }, nextN: 4 }), STATE, 60)
  expect(inner(lines[0] ?? '')).toContain('3 readings')
  const label = lines.findIndex((l) => inner(l) === 'History')
  expect(label, 'a History label').toBeGreaterThan(1)
  const row = (n: number) => inner(lines[indexOfLine(lines, `#${n} `, label)] ?? '')
  expect(indexOfLine(lines, '#1 ', label), 'a row for #1').toBeGreaterThan(label)
  expect(row(1).endsWith('✓'), 'a right verdict').toBe(true)
  expect(row(2).endsWith('✗'), 'a wrong verdict').toBe(true)
  expect(flat(lines.slice(2, label)), 'the live card is the newest reading').toContain('Step text of reading 3.')
})

// Slice 12: every file of core/golden_readings renders in the pane at widths 36, 60, and 100, with no line wider than the width.
// A file added to the golden folder adds a case here with no edit of this test. The card rows themselves are checked above.
test('the pane sees the golden readings of the core', () => {
  expect(goldens().length).toBeGreaterThanOrEqual(7)
})

for (const g of goldens()) {
  for (const columns of [36, 60, 100]) {
    test(`golden ${g.name} renders at width ${columns} without throwing, and no line is wider`, async () => {
      const mod = await load('reader_pane/reader_pane.ts')
      expect(typeof mod.paneLines, 'reader_pane.ts exports paneLines').toBe('function')
      const lines = mod.paneLines(modelOf(g), STATE, columns) as string[]
      expect(lines.length, 'the pane draws rows').toBeGreaterThan(2)
      expect(lines.filter((l) => width(l) > columns)).toEqual([])
    })
  }
}
