// Slice 10: every golden reading of core/golden_readings gives its expected card in the pane and its expected draft.
// The plugin holds a vendored copy of the core at hosts/claude-code/core (made by `npm run sync-core`), because the engine
// follows no link that leaves the plugin folder, and a plugin file may import no json and read no file.
// A file added to the golden folder adds a case here, with no edit of this test. Values are asserted, not the layout.
import { expect, test } from 'claude-code/testing'
import * as coreDraft from '../core/cards_generation/draft_text'
import * as coreLabels from '../core/cards_generation/answer_labels'
import * as coreNames from '../core/cards_generation/plain_names'
import { loadGolden } from '../core/golden_readings/load_golden'
import * as hookDraft from '../hooks/draft'
import * as hookLabels from '../hooks/labels'
import * as hookNames from '../hooks/names'
import { OPTIONS, PANE, stubEngine, stubStore } from './fakes'

const cases = loadGolden()

// The React key of each key of the key row, by its hotkey.
const KEY_NODE = (n: number): Record<string, string> => ({ s: 'send', e: 'edit', r: `right-${n}`, w: `wrong-${n}`, m: 'summary' })

// Gives the pane the selection of the golden file with the presses of a person: an option, a free text, a step, the summary key.
async function select(ui: any, g: (typeof cases)[number]) {
  const steps = (g.reading.result?.steps ?? []) as Record<string, any>[]
  const chosen = new Set<number>()
  for (const [key, labels] of Object.entries(g.act.picks as Record<string, string[]>)) {
    const [i, j] = key.split('.').map(Number) as [number, number]
    for (const label of labels) {
      const k = (steps[i]?.detail.questions[j].options as { label: string }[]).findIndex((o) => o.label === label)
      await ui.press({ key: `opt-${i}-${j}-${k}` })
      chosen.add(i)
    }
  }
  for (const [key, text] of Object.entries(g.act.other as Record<string, string>)) {
    const [i, j] = key.split('.').map(Number) as [number, number]
    await ui.input({ key: `other-${i}-${j}`, text })
    chosen.add(i)
  }
  for (const i of g.act.steps as number[]) if (!chosen.has(i)) await ui.press({ key: `step-${i}` })
  if (g.act.summaryClosed) await ui.press({ key: 'summary' })
}

test('the plugin sees the golden readings through its vendored core', () => {
  expect(cases.length).toBeGreaterThanOrEqual(7)
})

for (const g of cases) {
  test(`golden ${g.name}: the pane draws the expected card and draft`, { options: OPTIONS }, async ($, on) => {
    const sessionId = g.reading.sessionId as string
    const card = g.expected.card
    stubEngine(on)
    on('session.id', () => ({ value: sessionId }))
    const data = stubStore(on)
    data.set(`readings:${sessionId}`, [g.reading])
    if (g.mark) data.set(`marks:${sessionId}`, { [String(g.reading.n)]: g.mark })
    const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
    await select(ui, g)

    expect((await ui.find({ key: 'title' }))?.text, 'the title row holds the number and a time').toMatch(new RegExp(`^#${card.n} \\d\\d:\\d\\d$`))
    expect((await ui.find({ key: 'status' }))?.text, 'the status text').toBe(card.head.status)
    expect((await ui.find({ key: 'priority' }))?.text, 'the priority name').toBe(card.head.priority ?? undefined)
    expect(Boolean(await ui.find({ key: 'needs' })), 'the needs you mark').toBe(card.head.needsYou)
    expect(Boolean(await ui.find({ type: 'Text', text: 'score unproven' })), 'the score unproven tag').toBe(card.head.scoreTag === 'score unproven')

    for (const step of card.steps as { i: number; no: number | null; text: string; kind: string; selected: boolean; sendable: boolean }[]) {
      const row = await ui.find({ key: `step-${step.i}` })
      if (step.no === null) {
        expect(row, `step ${step.i} is a notify step and draws no row`).toBeUndefined()
        continue
      }
      expect(row?.text, `step ${step.i} head and number`).toContain(`${step.no}. ${step.text}`)
      const decide = g.reading.result.steps[step.i]?.detail?.role === 'decide'
      if (step.sendable && !decide) expect(row?.text, `step ${step.i} selection`).toMatch(step.selected ? /^\[x\] / : /^\[ \] /)
      if (!step.sendable) expect(row?.text, `step ${step.i} cannot be sent`).toMatch(/^\[-\] /)
    }

    const items = (card.digest?.openItems ?? []) as string[]
    for (const [k, item] of items.entries()) expect((await ui.find({ key: `open-item-${k}` }))?.text, `open item ${k}`).toBe(`· ${item}`)

    const draft = await ui.find({ key: 'draft' })
    if (card.draft) expect(draft?.text, 'the draft block').toBe(card.draft.text || 'Provide your response')
    else expect(draft, 'no draft block').toBeUndefined()

    for (const key of card.keys as { key: string; label: string; enabled: boolean }[]) {
      const node = await ui.find({ key: KEY_NODE(card.n)[key.key] as string })
      expect(node?.text, `key ${key.key} label`).toBe(key.label)
      expect(!node?.props?.dimColor, `key ${key.key} enabled`).toBe(key.enabled)
    }
    for (const absent of ['s', 'e'].filter((k) => !card.keys.some((key: { key: string }) => key.key === k))) {
      expect(await ui.find({ key: KEY_NODE(card.n)[absent] as string }), `key ${absent} is not drawn`).toBeUndefined()
    }
    await ui.unmount()
  })
}

// The three one-line re-exports keep the 25 existing test files valid. They give the very functions of the core.
const same = (hook: Record<string, unknown>, core: Record<string, unknown>, names: string[]) => {
  for (const name of names) {
    expect(typeof core[name], `core exports ${name}`).toBe('function')
    expect(hook[name], `the hook gives the core ${name}`).toBe(core[name])
  }
}

test('hooks/draft, hooks/labels, and hooks/names re-export the functions of the core', () => {
  same(hookDraft, coreDraft, ['canSend', 'visibleNo', 'draftOf'])
  same(hookLabels, coreLabels, ['answerLabels', 'agentSummary', 'answersOf'])
  same(hookNames, coreNames, ['statusName', 'priorityName', 'abstainName', 'briefName', 'stepName'])
})
