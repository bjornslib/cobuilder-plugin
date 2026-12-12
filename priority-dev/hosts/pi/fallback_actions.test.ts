// Slice 13: the fallback surface gains Send, Edit, Right, Wrong, Note, and the decide question dialogs (epic-E6-design, "Slice 13 detail"; IxD 7.3).
// No overlay handle (RPC mode, or a terminal that is too narrow): `/priority-pane` opens ctx.ui.select with the steps that can send.
// Each pick toggles a step, and the menu opens again. A last item Send, Edit, Right, Wrong, or Note acts like its key.
// A decide question opens ctx.ui.select for its options and ctx.ui.input for Other. The test script plays the person: one choice for each ctx.ui.select call.
import { expect, test } from 'vitest'
import { stopAndRead } from './test_support/fake_pi'
import type { Host } from './test_support/fake_pi'
import { DECIDE, TURN_STEPS, choose, draftText, marks, start } from './test_support/act_support'
import type { MenuStep } from './test_support/act_support'

const STEP_ROW = (no: number) => new RegExp(`^\\[.\\] ${no}\\.`)

async function menuHost(o: Parameters<typeof start>[0] = {}) {
  const started = await start({ handle: 'none', ...o })
  await started.host.runCommand('priority-on')
  await stopAndRead(started.host, 'L1')
  return started
}

// Plays the menu: one entry of `plays` for each select call.
async function openMenu(host: Host, rec: { menu: MenuStep[] }, ...plays: MenuStep[]) {
  rec.menu.push(...plays)
  const before = host.selects.length
  await host.runCommand('priority-pane')
  return host.selects.slice(before)
}

test('the menu lists the sendable steps and the items Send, Edit, Right, Wrong, and Note', async () => {
  const { host, rec } = await menuHost()
  const calls = await openMenu(host, rec)
  const options = calls[0]?.options ?? []
  expect(options.some((o) => STEP_ROW(1).test(o)), 'step 1').toBe(true)
  expect(options.some((o) => STEP_ROW(2).test(o)), 'step 2').toBe(true)
  for (const item of ['Send', 'Edit', 'Right', 'Wrong', 'Note']) expect(options.some((o) => o.startsWith(item)), `the item ${item}`).toBe(true)
})

test('a pick toggles its step and opens the menu again with the step marked', async () => {
  const { host, rec } = await menuHost()
  const calls = await openMenu(host, rec, choose(STEP_ROW(1)))
  expect(calls.length, 'the menu opened a second time').toBe(2)
  expect(calls[0]?.options.some((o) => /^\[ \] 1\./.test(o)), 'step 1 starts unselected').toBe(true)
  expect(calls[1]?.options.some((o) => /^\[x\] 1\./.test(o)), 'step 1 is selected in the second menu').toBe(true)
})

test('pick a step, then Send: the draft goes out once as the user message and the sent mark is saved', async () => {
  const { host, rec } = await menuHost()
  await openMenu(host, rec, choose(STEP_ROW(1)), choose(/^Send/))
  expect(rec.sent.length).toBe(1)
  expect(rec.sent[0]?.[0]).toBe(draftText(TURN_STEPS, [0]))
  expect(marks(host).at(-1)).toMatchObject({ n: 1, mark: { sent: { how: 'submit', steps: [0] } } })
})

test('pick a step, then Edit: the draft goes into the editor and nothing is sent', async () => {
  const { host, rec } = await menuHost()
  await openMenu(host, rec, choose(STEP_ROW(2)), choose(/^Edit/))
  expect(rec.edits).toEqual([draftText(TURN_STEPS, [1])])
  expect(rec.sent).toEqual([])
})

test('Send with nothing picked sends nothing and saves no mark', async () => {
  const { host, rec } = await menuHost()
  const calls = await openMenu(host, rec, choose(/^Send/))
  expect(calls[0]?.options.some((o) => o.startsWith('Send')), 'the menu has a Send item to press').toBe(true)
  expect(rec.sent).toEqual([])
  expect(marks(host)).toEqual([])
})

test('Right, Wrong, and Note set the verdict and the note on the mark of the newest reading', async () => {
  const { host, rec } = await menuHost()
  rec.answers.push('fine in RPC mode')
  await openMenu(host, rec, choose(/^Right/), choose(/^Note/), choose(/^Wrong/))
  expect(rec.inputs.length, 'Note opens one input dialog').toBe(1)
  expect(marks(host).map((m) => m.mark.verdict), 'the verdicts in order of the presses').toContain('right')
  expect(marks(host).at(-1)).toMatchObject({ sessionId: 'S-pi-1', n: 1, mark: { verdict: 'wrong', note: 'fine in RPC mode' } })
})

test('a decide step opens a select dialog for its options, and a pick enters the draft', async () => {
  const { host, rec } = await menuHost()
  let dialog: string[] = []
  const options: MenuStep = (_title, shown) => {
    dialog = shown
    return shown.find((o) => o.includes('$.store'))
  }
  await openMenu(host, rec, choose(STEP_ROW(3)), options, choose(/^Send/))
  expect(dialog.some((o) => o.includes('$.store')), 'the option $.store').toBe(true)
  expect(dialog.some((o) => o.includes('a JSONL file')), 'the option a JSONL file').toBe(true)
  expect(rec.sent.length).toBe(1)
  expect(rec.sent[0]?.[0]).toBe(draftText(TURN_STEPS, [DECIDE], { '2.0': ['$.store'] }))
})

test('Other in the decide dialog opens ctx.ui.input, and the typed answer enters the draft', async () => {
  const { host, rec } = await menuHost()
  rec.answers.push('per session')
  await openMenu(host, rec, choose(STEP_ROW(3)), choose(/other/i), choose(/^Send/))
  expect(rec.inputs.length, 'one input dialog for Other').toBe(1)
  expect(rec.sent.length).toBe(1)
  expect(rec.sent[0]?.[0]).toBe(draftText(TURN_STEPS, [DECIDE], {}, { '2.0': 'per session' }))
})
