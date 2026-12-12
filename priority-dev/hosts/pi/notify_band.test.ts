// Slice 13: the notify band, the toast, and the clear on a submitted prompt (epic-E6-design, "Slice 13 detail"; IxD 3.2 "Status line, notify band, toast", 4.1, 6.3).
// Band: ctx.ui.setWidget("priority-notify", lines, { placement: "aboveEditor" }), at most 3 notify lines, then `+<k> more in the pane`.
// Toast: one ctx.ui.notify(text, "warning") for each reading that is done, not abstained, and needs_human.
// Slice 12's reader_status.test.ts holds the status text. This file holds what slice 13 adds.
import { expect, test } from 'vitest'
import { load, makeHost, readingAnswer, settle, stopAndRead, until } from './test_support/fake_pi'
import type { Host } from './test_support/fake_pi'
import { reading } from './test_support/pane_support'
import { BAND, ESC, STATUS, start, statusNow, text, widgetLines, withReading } from './test_support/act_support'

const notify = (excerpt: string) => ({ kind: 'notify', excerpt })
const withNotify = (count: number) => [{ kind: 'reply', text: 'Run the tests first.' }, ...Array.from({ length: count }, (_, i) => notify(`excerpt-${'abcdef'[i]}`))]
const excerptLines = (host: Host) => widgetLines(host, BAND).filter((l) => /excerpt-[a-f]/.test(l))
const warnings = (host: Host) => host.notices.filter((n) => n.type === 'warning')

// The pane is closed after two esc presses (the first unfocuses, the second hides).
async function closePane(host: Host) {
  host.live()?.component.handleInput(ESC)
  host.live()?.component.handleInput(ESC)
  await settle()
  expect(host.live(), 'the pane is closed').toBeUndefined()
}

test('a reading with one notify step puts one line with its excerpt in the band above the editor', async () => {
  const { host } = await withReading({ steps: withNotify(1) })
  await until(() => excerptLines(host).length > 0, 'a notify line in the band')
  expect(excerptLines(host).length).toBe(1)
  const band = host.widgets.filter((w) => w.key === BAND).at(-1)
  expect(band?.options, 'above the editor').toMatchObject({ placement: 'aboveEditor' })
})

test('three notify steps give three lines and no more-line, and five give three lines and one line that counts the other two', async () => {
  const three = await withReading({ steps: withNotify(3) })
  await until(() => excerptLines(three.host).length > 0, 'the band')
  expect(excerptLines(three.host).length).toBe(3)
  expect(widgetLines(three.host, BAND).some((l) => /more in the pane/.test(l)), 'no more-line for three').toBe(false)

  const five = await withReading({ steps: withNotify(5) })
  await until(() => excerptLines(five.host).length > 0, 'the band')
  expect(excerptLines(five.host).length, 'at most 3 notify lines').toBe(3)
  expect(excerptLines(five.host).join(' '), 'the first three steps, in order').toMatch(/excerpt-a.*excerpt-b.*excerpt-c/)
  expect(widgetLines(five.host, BAND).filter((l) => /\+2 more in the pane/.test(l)).length, 'one line: +2 more in the pane').toBe(1)
})

test('with the pane open the band holds no summary line, and with the pane closed it holds the summary line of the newest reading too', async () => {
  const open = await withReading({ steps: withNotify(1) })
  await until(() => excerptLines(open.host).length > 0, 'the band')
  expect(widgetLines(open.host, BAND).some((l) => l.includes('#1')), 'no summary line while the pane is open').toBe(false)

  const closed = await start({ steps: withNotify(1) })
  await closed.host.runCommand('priority-on')
  await closePane(closed.host)
  await stopAndRead(closed.host, 'L1')
  await until(() => excerptLines(closed.host).length > 0, 'the band')
  expect(widgetLines(closed.host, BAND).some((l) => l.includes('#1')), 'the summary line names reading 1').toBe(true)
  expect(excerptLines(closed.host).length, 'and the notify line shows').toBe(1)
})

// One toast for each reading that is done, not abstained, and needs_human. The reads in order: needs you, abstain, calm, failed, needs you.
test('each done, non-abstain, needs_human reading gives one warning toast, and an abstain, a calm reading, and a failed reading give none', async () => {
  const reads: Record<string, unknown>[] = [
    {},
    { abstain: { reason: 'model_error' }, status: null, priority: null, steps: [] },
    { needs_human: false, status: 'done' },
    { failed: true },
    {},
  ]
  let k = 0
  const { host } = await start({
    exec: () => {
      const over = reads[k++] ?? {}
      return over.failed ? { stdout: '', stderr: 'boom', code: 1 } : readingAnswer({ steps: [{ kind: 'reply', text: 'Hello.' }], ...over })
    },
  })
  await host.runCommand('priority-on')
  const counts: number[] = []
  for (const leaf of ['L1', 'L2', 'L3', 'L4', 'L5']) {
    await stopAndRead(host, leaf)
    await settle()
    counts.push(warnings(host).length)
  }
  expect(counts, 'toasts after each reading').toEqual([1, 1, 1, 1, 2])
  expect(warnings(host)[0]?.message, 'the first toast names reading 1').toContain('#1')
  expect(warnings(host)[1]?.message, 'the second toast names reading 5').toContain('#5')
})

test('the input event clears the status line and the notify lines, and with the pane closed the summary line stays', async () => {
  const { host } = await start({ steps: withNotify(2) })
  await host.runCommand('priority-on')
  await closePane(host)
  await stopAndRead(host, 'L1')
  await until(() => excerptLines(host).length === 2, 'the notify lines')
  expect(statusNow(host), 'the status line shows reading 1').toContain('#1')
  await host.fire('input', { text: 'next prompt', source: 'interactive' })
  await settle()
  expect(statusNow(host), 'the status line is cleared').toBeUndefined()
  expect(host.statuses.every((s) => s.key === STATUS), 'only the one status key').toBe(true)
  expect(excerptLines(host), 'the notify lines are removed').toEqual([])
  expect(widgetLines(host, BAND).some((l) => l.includes('#1')), 'the summary line stays until the pane opens').toBe(true)
})

test('the input event turns the open pane stale, and the handler does not swallow or change the prompt', async () => {
  const { host } = await withReading()
  expect(text(host).includes('#2'), 'fresh: no stale row').toBe(false)
  const results: unknown[] = []
  for (const handler of host.handlers.get('input') ?? []) results.push(await handler({ type: 'input', text: 'next prompt', source: 'interactive' }, host.ctx))
  expect(host.handlers.has('input'), 'the package listens to input').toBe(true)
  await settle()
  expect(text(host), 'the stale row names the next reading').toContain('#2')
  for (const result of results) {
    const action = typeof result === 'object' && result !== null && 'action' in result ? result.action : undefined
    expect(result === undefined || action === 'continue', 'the handler lets the prompt go on').toBe(true)
  }
})

test('after the input event, the next saved reading is live again, and a turn that ends aborted gives the previous card back', async () => {
  const { host } = await withReading()
  await host.fire('input', { text: 'next prompt', source: 'interactive' })
  await settle()
  expect(text(host), 'stale').toContain('#2')
  host.setLeaf('L2')
  await host.fire('agent_settled', { aborted: true })
  await settle()
  expect(text(host).includes('#2'), 'an aborted turn gives no reading, so the card is live again').toBe(false)
  await host.fire('input', { text: 'again', source: 'interactive' })
  await settle()
  expect(text(host)).toContain('#2')
  await stopAndRead(host, 'L3')
  await settle()
  expect(text(host), 'the new reading is the card').toMatch(/#2 \d\d:\d\d/)
  expect(text(host).includes('#3'), 'no stale row after the reading is saved').toBe(false)
})

test('with the reader off, the input event sets no status and no widget', async () => {
  const { host } = await start()
  await host.fire('input', { text: 'next prompt', source: 'interactive' })
  await settle()
  expect(host.statuses).toEqual([])
  expect(host.widgets).toEqual([])
})

// The unit forms of reader_status.ts: applyReading with the band and the toast, and clearOnPrompt.

async function statusModule() {
  const mod = await load('reader_pane/reader_status.ts')
  expect(typeof mod.applyReading, 'reader_status.ts exports applyReading').toBe('function')
  expect(typeof mod.clearOnPrompt, 'reader_status.ts exports clearOnPrompt').toBe('function')
  return mod as { applyReading(ctx: unknown, r: unknown, paneOpen: boolean): void; clearOnPrompt(ctx: unknown): void }
}

const done = (n: number, steps: unknown[], over: Record<string, unknown> = {}) =>
  reading(n, { result: { status: 'waiting_answer', needs_human: true, priority: 'P1', steps, abstain: null }, ...over })

test('applyReading draws one band line for each notify step, three at most, then the more-line', async () => {
  const { applyReading } = await statusModule()
  const host = makeHost()
  applyReading(host.ctx, done(4, withNotify(4)), true)
  const band = widgetLines(host, BAND)
  expect(band.filter((l) => /excerpt-[a-f]/.test(l)).length).toBe(3)
  expect(band.filter((l) => /\+1 more in the pane/.test(l)).length).toBe(1)
})

test('applyReading gives one warning toast for a done needs_human reading and none for an abstain', async () => {
  const { applyReading } = await statusModule()
  const host = makeHost()
  applyReading(host.ctx, done(5, []), false)
  expect(warnings(host).length).toBe(1)
  expect(warnings(host)[0]?.message).toContain('#5')
  const quiet = makeHost()
  applyReading(quiet.ctx, reading(6, { result: { status: null, needs_human: true, priority: null, steps: [], abstain: { reason: 'model_error' } } }), false)
  expect(warnings(quiet), 'an abstain is not a toast').toEqual([])
})

test('clearOnPrompt clears the status line and removes the notify lines', async () => {
  const { applyReading, clearOnPrompt } = await statusModule()
  const host = makeHost()
  applyReading(host.ctx, done(7, withNotify(2)), true)
  expect(statusNow(host), 'the status line is set first').toContain('#7')
  expect(widgetLines(host, BAND).some((l) => /excerpt-a/.test(l)), 'and the band holds a notify line').toBe(true)
  clearOnPrompt(host.ctx)
  expect(statusNow(host)).toBeUndefined()
  expect(widgetLines(host, BAND).some((l) => /excerpt-/.test(l)), 'the notify lines are gone').toBe(false)
})
