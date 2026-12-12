// Slice 13: Send and Edit (epic-E6-design, "Slice 13 detail"; IxD 3.2 draft block, 4.1, 5.2).
// `s` sends the draft as a user message, clears the selection, records `sent` on the mark, and the pane goes stale. `e` fills the editor and unfocuses the pane.
// The draft text comes from the core (draftOf, and the expected.draft of the turn-end golden file), never from a string typed here.
// The first block drives send_draft.ts. The second block presses the keys of the open Pi pane through the package entry. OMP is in omp_actions.test.ts.
import { expect, test } from 'vitest'
import { load, makeHost, readingAnswer, settle, stopAndRead, until } from '../test_support/fake_pi'
import { DOWN, ENTER, TURN, TURN_STEPS, draftText, instrument, keyRow, lines, marks, press, removeEditor, text, withReading } from '../test_support/act_support'

const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/

async function sendModule() {
  const mod = await load('draft_sending/send_draft.ts')
  expect(typeof mod.sendDraft, 'send_draft.ts exports sendDraft').toBe('function')
  expect(typeof mod.editDraft, 'send_draft.ts exports editDraft').toBe('function')
  return mod as {
    sendDraft(pi: unknown, ctx: unknown, reading: unknown, act: unknown, mark: unknown): Promise<Record<string, any>>
    editDraft(ctx: unknown, reading: unknown, act: unknown): Record<string, any> | Promise<Record<string, any>>
  }
}

const noSteps = { ...TURN.act, steps: [], picks: {}, other: {} }

test('sendDraft sends the draft of the selected steps once, as the user message, and returns the mark with sent and the cleared selection', async () => {
  const { sendDraft } = await sendModule()
  const host = makeHost()
  const rec = instrument(host)
  const result = await sendDraft(host.pi, host.ctx, TURN.reading, TURN.act, TURN.mark)
  expect(rec.sent.length, 'one sendUserMessage call').toBe(1)
  expect(rec.sent[0]?.[0], 'the golden draft text, exactly').toBe(TURN.expected.draft.text)
  expect(rec.edits, 'the editor is not touched').toEqual([])
  expect(result.mark.sent).toMatchObject({ how: 'submit', steps: TURN.expected.draft.steps, text: TURN.expected.draft.text })
  expect(result.mark.sent.at, 'an ISO time').toMatch(ISO)
  expect(result.mark.verdict, 'the verdict that the mark already held stays').toBe(TURN.mark?.verdict)
  expect(result.act.steps, 'the selection is cleared').toEqual([])
  expect(result.act.picks).toEqual({})
  expect(result.act.other).toEqual({})
})

test('sendDraft on a card with no mark gives a mark with no verdict, an empty note, and sent', async () => {
  const { sendDraft } = await sendModule()
  const host = makeHost()
  instrument(host)
  const result = await sendDraft(host.pi, host.ctx, TURN.reading, TURN.act, undefined)
  expect(result.mark).toMatchObject({ verdict: null, note: '', sent: { how: 'submit', steps: TURN.expected.draft.steps } })
  expect(result.mark.at, 'the mark has a time').toMatch(ISO)
})

test('sendDraft with no steps selected sends nothing and gives a notice and no mark', async () => {
  const { sendDraft } = await sendModule()
  const host = makeHost()
  const rec = instrument(host)
  const result = await sendDraft(host.pi, host.ctx, TURN.reading, noSteps, undefined)
  expect(typeof result.notice, 'a notice').toBe('string')
  expect(result.notice.length).toBeGreaterThan(0)
  expect('mark' in result, 'no mark').toBe(false)
  expect(rec.sent, 'zero sendUserMessage calls').toEqual([])
})

test('editDraft puts the draft in the editor once, sends nothing, and returns an act', async () => {
  const { editDraft } = await sendModule()
  const host = makeHost()
  const rec = instrument(host)
  const result = await editDraft(host.ctx, TURN.reading, TURN.act)
  expect(rec.edits, 'setEditorText once, with the golden draft').toEqual([TURN.expected.draft.text])
  expect(rec.sent, 'sendUserMessage zero times').toEqual([])
  expect('notice' in result, 'no notice').toBe(false)
  expect(result.act, 'the next act').toBeDefined()
})

test('editDraft with no steps selected, or with no editor, fills nothing and gives a notice', async () => {
  const { editDraft } = await sendModule()
  const none = makeHost()
  const noneRec = instrument(none)
  const empty = await editDraft(none.ctx, TURN.reading, noSteps)
  expect(typeof empty.notice, 'no steps: a notice').toBe('string')
  expect(noneRec.edits).toEqual([])

  const bare = makeHost()
  const bareRec = instrument(bare)
  removeEditor(bare)
  const result = await editDraft(bare.ctx, TURN.reading, TURN.act)
  expect(typeof result.notice, 'no editor: a notice').toBe('string')
  expect(result.notice.length).toBeGreaterThan(0)
  expect(bareRec.sent, 'nothing is sent instead').toEqual([])
})

// The keys of the open pane, on the package.

const FIRST = draftText(TURN_STEPS, [0])

test('Pi, s with step 1 selected sends its draft once, clears the selection, saves the sent mark, and the pane turns stale', async () => {
  const { host, rec } = await withReading()
  await press(host, '1')
  expect(text(host), 'step 1 is selected').toContain('[x] 1.')
  await press(host, 's')
  expect(rec.sent.length, 'one sendUserMessage call').toBe(1)
  expect(rec.sent[0]?.[0]).toBe(FIRST)
  expect(text(host), 'the selection is cleared').toContain('[ ] 1.')
  expect(text(host).includes('[x]'), 'no selected row').toBe(false)
  const saved = marks(host)
  expect(saved.length, 'one priority.mark entry').toBe(1)
  expect(saved[0]).toMatchObject({ sessionId: 'S-pi-1', n: 1, mark: { sent: { how: 'submit', steps: [0], text: FIRST } } })
  expect(saved[0]?.mark.sent.at).toMatch(ISO)
  expect(text(host), 'the stale row names the next reading, #2').toContain('#2')
  expect(host.overlays.length, 'the pane stays one overlay').toBe(1)
  expect(host.overlays[0]?.closed, 'Pi keeps the pane open after Send').toBe(false)
})

test('Pi, s with a reply and a picked decide option sends the whole golden draft', async () => {
  const { host, rec } = await withReading()
  // Row 1 is the reply, row 2 the continue_until, then the two options of the decide question.
  await press(host, '1', DOWN, DOWN, ENTER)
  await press(host, 's')
  expect(rec.sent.length).toBe(1)
  expect(rec.sent[0]?.[0], 'steps 1 and 3 with the pick $.store: the golden draft').toBe(TURN.expected.draft.text)
  expect(marks(host)[0]?.mark.sent.steps).toEqual(TURN.expected.draft.steps)
})

test('Pi, s with nothing selected sends nothing, saves no mark, and the pane shows a notice and stays live', async () => {
  const { host, rec } = await withReading()
  const before = lines(host).join('\n')
  await press(host, 's')
  expect(lines(host).join('\n'), 'the pane draws a notice').not.toBe(before)
  expect(rec.sent, 'zero sendUserMessage calls').toEqual([])
  expect(marks(host), 'no mark').toEqual([])
  expect(text(host).includes('#2'), 'not stale: nothing was sent').toBe(false)
  await press(host, '1')
  expect(text(host), 'the notice clears on the next key press and the step selects').toContain('[x] 1.')
})

test('Pi, s on a stale pane sends nothing, while the rows still toggle', async () => {
  const { host, rec } = await withReading()
  await press(host, '1', 's')
  expect(rec.sent.length, 'the first send went out').toBe(1)
  expect(text(host), 'the pane is stale').toContain('#2')
  await press(host, '1')
  expect(text(host), 'the row still toggles on a stale card').toContain('[x] 1.')
  await press(host, 's')
  expect(rec.sent.length, 'no second send while stale').toBe(1)
  expect(marks(host).length, 'no second mark').toBe(1)
})

test('Pi, s while a reading runs is stale and sends nothing', async () => {
  const gate = Promise.withResolvers<void>()
  let reads = 0
  const { host, rec } = await withReading({
    exec: async () => {
      if (++reads > 1) await gate.promise
      return readingAnswer({ steps: TURN_STEPS })
    },
  })
  host.setLeaf('L2')
  await host.fire('agent_settled', { aborted: false })
  await until(() => reads === 2, 'the second read has started')
  await press(host, '1')
  expect(text(host), 'the row toggles while the next reading runs').toContain('[x] 1.')
  await press(host, 's')
  expect(rec.sent, 'Send does nothing on a stale pane').toEqual([])
  expect(marks(host)).toEqual([])
  gate.resolve()
})

test('Pi, the next reading after a send is live with an empty selection', async () => {
  const { host } = await withReading()
  await press(host, '1', 's')
  expect(text(host)).toContain('#2')
  await stopAndRead(host, 'L2')
  await settle()
  expect(text(host), 'the title row of reading 2').toMatch(/#2 \d\d:\d\d/)
  expect(text(host), 'the selection of the new card starts empty').toContain('[ ] 1.')
  expect(text(host).includes('#3'), 'no stale row').toBe(false)
})

test('Pi, e with step 1 selected puts the draft in the editor, sends nothing, and unfocuses the pane', async () => {
  const { host, rec } = await withReading()
  await press(host, '1')
  expect(host.overlays[0]?.unfocusCount).toBe(0)
  await press(host, 'e')
  expect(rec.edits, 'setEditorText once, with the draft').toEqual([FIRST])
  expect(rec.sent, 'sendUserMessage zero times').toEqual([])
  expect(host.overlays[0]?.unfocusCount, 'the pane gave the focus back').toBe(1)
  expect(host.overlays[0]?.hideCount, 'and stays open').toBe(0)
  expect(host.live(), 'a live overlay').toBeDefined()
})

test('Pi, e with no editor leaves the focus in the pane, sends nothing, and draws a notice', async () => {
  const { host, rec } = await withReading()
  removeEditor(host)
  await press(host, '1')
  const before = lines(host).join('\n')
  await press(host, 'e')
  expect(lines(host).join('\n'), 'the pane draws a notice').not.toBe(before)
  expect(rec.edits).toEqual([])
  expect(rec.sent).toEqual([])
  expect(host.overlays[0]?.unfocusCount, 'the pane keeps the focus').toBe(0)
  expect(marks(host), 'no mark').toEqual([])
})

test('Pi, the key row dims Send and Edit with nothing selected and lights them with a selection', async () => {
  const { host } = await withReading()
  expect(keyRow(host)).toContain('s Send')
  const dim = lines(host)[1] ?? ''
  await press(host, '1')
  expect(lines(host)[1], 'the key row changes when a step is selected').not.toBe(dim)
})
