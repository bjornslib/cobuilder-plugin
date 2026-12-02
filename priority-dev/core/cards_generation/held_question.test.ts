// Slice 15: the pure part of a held question (epic-E7-design, "Types & Signatures", "core/cards_generation/held_question.ts").
// The functions are the ones that hosts/claude-code/hooks/hold.ts and ask.ts hold today (typedOr, answeredCount, allAnswered, answerOf, choose),
// plus heldAfter and questionView, which give the Pi pane the same answer shape and the same rows (ADR-0053, split parity).
// The golden `question-stop` file gives the expected draft text. No test here writes the draft wording by hand, except the arrow format of the golden file.
import { expect, test } from 'vitest'
import { loadGolden } from '../golden_readings/load_golden'
import { needModule } from '../test_support/need_module'

const held = () => needModule('cards_generation/held_question', () => import('./held_question'))

type Held = { toolUseId: string; questions: Question[]; picks: Record<number, string[]>; other: Record<number, string>; notice: string }
type Question = { question: string; header?: string; multiSelect?: boolean; options: { label: string; description?: string }[] }

const STORE: Question = {
  question: 'Which store keeps the marks?',
  header: 'Store',
  multiSelect: false,
  options: [{ label: 'session file', description: 'One entry per mark' }, { label: 'JSONL file', description: 'One file per session' }],
}
const CHECKS: Question = {
  question: 'Which checks run on save?',
  header: 'Checks',
  multiSelect: true,
  options: [{ label: 'Unit', description: 'Fast tests' }, { label: 'E2E' }, { label: 'Lint', description: 'Style checks' }],
}

const fresh = (questions: Question[] = [STORE, CHECKS], over: Partial<Held> = {}): Held => ({ toolUseId: 'toolu_01', questions, picks: {}, other: {}, notice: '', ...over })

test('DECLINED is the decline text of the tool', async () => {
  const { DECLINED } = await held()
  expect(DECLINED).toBe('The user declined to answer these questions.')
})

// ---- typedOr, answeredCount, allAnswered -------------------------------------------------

test('typedOr gives the picks of a question, and typed Other text replaces them', async () => {
  const { typedOr } = await held()
  expect(typedOr(fresh(), 0)).toEqual([])
  expect(typedOr(fresh([STORE, CHECKS], { picks: { 1: ['Unit', 'Lint'] } }), 1)).toEqual(['Unit', 'Lint'])
  expect(typedOr(fresh([STORE, CHECKS], { picks: { 1: ['Unit'] }, other: { 1: 'Smoke' } }), 1), 'Other text replaces the picks').toEqual(['Smoke'])
  expect(typedOr(fresh([STORE, CHECKS], { picks: { 0: ['JSONL file'] }, other: { 0: '   ' } }), 0), 'blank Other text counts as none').toEqual(['JSONL file'])
  expect(typedOr(fresh([STORE, CHECKS], { other: { 0: '  Redis  ' } }), 0), 'Other text is trimmed').toEqual(['Redis'])
})

test('answeredCount counts the questions that hold a pick or Other text, and allAnswered is false until each one does', async () => {
  const { answeredCount, allAnswered } = await held()
  expect(answeredCount(fresh())).toBe(0)
  expect(allAnswered(fresh())).toBe(false)
  const one = fresh([STORE, CHECKS], { picks: { 0: ['session file'] } })
  expect(answeredCount(one)).toBe(1)
  expect(allAnswered(one)).toBe(false)
  const typed = fresh([STORE, CHECKS], { picks: { 0: ['session file'] }, other: { 1: 'Smoke' } })
  expect(answeredCount(typed), 'Other text answers a question').toBe(2)
  expect(allAnswered(typed)).toBe(true)
  expect(allAnswered(fresh([STORE, CHECKS], { picks: { 0: ['session file'], 1: ['Unit'] } }))).toBe(true)
})

test('a held call with no questions is never answered', async () => {
  const { allAnswered } = await held()
  expect(allAnswered(fresh([]))).toBe(false)
})

// ---- answerOf ---------------------------------------------------------------------------

test('answerOf gives { questions, answers } with the question text as the key and a multi-select answer comma-joined', async () => {
  const { answerOf } = await held()
  const h = fresh([STORE, CHECKS], { picks: { 0: ['JSONL file'], 1: ['Unit', 'E2E'] } })
  expect(answerOf(h)).toEqual({ questions: [STORE, CHECKS], answers: { [STORE.question]: 'JSONL file', [CHECKS.question]: 'Unit, E2E' } })
})

test('answerOf takes Other text in place of the picks of that question', async () => {
  const { answerOf } = await held()
  const h = fresh([STORE, CHECKS], { picks: { 0: ['JSONL file'], 1: ['Unit'] }, other: { 0: 'Redis' } })
  expect(answerOf(h).answers).toEqual({ [STORE.question]: 'Redis', [CHECKS.question]: 'Unit' })
})

test('answerOf carries no response field: that field belongs to a decline', async () => {
  const { answerOf } = await held()
  const result = answerOf(fresh([STORE], { picks: { 0: ['session file'] } }))
  expect(Object.keys(result).sort()).toEqual(['answers', 'questions'])
})

// ---- heldAfter --------------------------------------------------------------------------

test('a pick on a single choice replaces the earlier pick', async () => {
  const { heldAfter } = await held()
  const a = heldAfter(fresh(), { kind: 'pick', i: 0, label: 'session file' })
  expect(a.picks[0]).toEqual(['session file'])
  const b = heldAfter(a, { kind: 'pick', i: 0, label: 'JSONL file' })
  expect(b.picks[0]).toEqual(['JSONL file'])
  expect(heldAfter(b, { kind: 'pick', i: 0, label: 'JSONL file' }).picks[0], 'the same pick again keeps it on a single choice').toEqual(['JSONL file'])
})

test('a pick on a multi choice toggles the label, in pick order', async () => {
  const { heldAfter } = await held()
  let h = fresh()
  h = heldAfter(h, { kind: 'pick', i: 1, label: 'Lint' })
  h = heldAfter(h, { kind: 'pick', i: 1, label: 'Unit' })
  expect(h.picks[1]).toEqual(['Lint', 'Unit'])
  h = heldAfter(h, { kind: 'pick', i: 1, label: 'Lint' })
  expect(h.picks[1], 'the same label again removes it').toEqual(['Unit'])
  expect(heldAfter(h, { kind: 'pick', i: 1, label: 'Unit' }).picks[1]).toEqual([])
})

test('a pick leaves the picks of the other questions, the questions, and the call id as they were, and clears the notice', async () => {
  const { heldAfter } = await held()
  const before = fresh([STORE, CHECKS], { picks: { 1: ['Unit'] }, notice: 'Answer each question first' })
  const after = heldAfter(before, { kind: 'pick', i: 0, label: 'session file' })
  expect(after.picks[1]).toEqual(['Unit'])
  expect(after.questions).toEqual([STORE, CHECKS])
  expect(after.toolUseId).toBe('toolu_01')
  expect(after.notice).toBe('')
})

test('an other change stores the text and clears the notice, and empty text gives the picks back', async () => {
  const { heldAfter, typedOr } = await held()
  const before = fresh([STORE, CHECKS], { picks: { 0: ['session file'] }, notice: 'Answer each question first' })
  const typed = heldAfter(before, { kind: 'other', i: 0, text: 'Redis' })
  expect(typed.other[0]).toBe('Redis')
  expect(typed.notice).toBe('')
  expect(typed.picks[0], 'the pick stays stored, and the text replaces it in the answer').toEqual(['session file'])
  expect(typedOr(typed, 0)).toEqual(['Redis'])
  expect(typedOr(heldAfter(typed, { kind: 'other', i: 0, text: '' }), 0), 'cleared text shows the pick again').toEqual(['session file'])
})

test('a notice change sets the notice and nothing else', async () => {
  const { heldAfter } = await held()
  const before = fresh([STORE, CHECKS], { picks: { 0: ['session file'] }, other: { 1: 'Smoke' } })
  const after = heldAfter(before, { kind: 'notice', text: 'Answer each question first' })
  expect(after).toEqual({ ...before, notice: 'Answer each question first' })
})

test('heldAfter returns a new value and leaves its input as it was', async () => {
  const { heldAfter } = await held()
  const before = fresh([STORE, CHECKS], { picks: { 1: ['Unit'] } })
  const snapshot = structuredClone(before)
  const after = heldAfter(before, { kind: 'pick', i: 1, label: 'E2E' })
  expect(before, 'the input did not change').toEqual(snapshot)
  expect(after).not.toBe(before)
  expect(after.picks[1]).toEqual(['Unit', 'E2E'])
})

// ---- questionView ------------------------------------------------------------------------

test('questionView numbers the questions from 1 and carries the text, the header chip, and the several flag', async () => {
  const { questionView } = await held()
  const view = questionView(fresh())
  expect(view.questions.map((q: { no: number }) => q.no)).toEqual([1, 2])
  expect(view.questions.map((q: { text: string }) => q.text)).toEqual([STORE.question, CHECKS.question])
  expect(view.questions.map((q: { header?: string }) => q.header)).toEqual(['Store', 'Checks'])
  expect(view.questions.map((q: { several: boolean }) => q.several), 'only the multi-select question is several').toEqual([false, true])
})

test('questionView gives each option its label and description, with [ ] for an unpicked one', async () => {
  const { questionView } = await held()
  const view = questionView(fresh())
  expect(view.questions[0].options).toEqual([
    { label: 'session file', description: 'One entry per mark', marker: '[ ]' },
    { label: 'JSONL file', description: 'One file per session', marker: '[ ]' },
  ])
  const checks = view.questions[1].options
  expect(checks.map((o: { label: string }) => o.label)).toEqual(['Unit', 'E2E', 'Lint'])
  expect(checks[1].description, 'an option with no description has none').toBeUndefined()
})

test('the marker of a picked option is [•] on a single choice and [x] on a multi choice', async () => {
  const { questionView } = await held()
  const view = questionView(fresh([STORE, CHECKS], { picks: { 0: ['JSONL file'], 1: ['Unit', 'Lint'] } }))
  expect(view.questions[0].options.map((o: { marker: string }) => o.marker)).toEqual(['[ ]', '[•]'])
  expect(view.questions[1].options.map((o: { marker: string }) => o.marker)).toEqual(['[x]', '[ ]', '[x]'])
})

test('the Other row of a question holds the typed text, and a question with no text shows none of it', async () => {
  const { questionView } = await held()
  const view = questionView(fresh([STORE, CHECKS], { other: { 0: 'Redis' } }))
  expect(typeof view.questions[0].other).toBe('string')
  expect(view.questions[0].other).toContain('Redis')
  expect(view.questions[1].other).not.toContain('Redis')
})

test('the draft holds one line for each answered question, and its text is empty with no answer', async () => {
  const { questionView } = await held()
  expect(questionView(fresh()).draft.text).toBe('')
  const one = questionView(fresh([STORE, CHECKS], { picks: { 0: ['session file'] } })).draft
  expect(one.text).toBe(`${STORE.question} → session file`)
  const both = questionView(fresh([STORE, CHECKS], { picks: { 0: ['session file'], 1: ['Unit', 'E2E'] } })).draft
  expect(both.text.split('\n')).toEqual([`${STORE.question} → session file`, `${CHECKS.question} → Unit, E2E`])
})

test('the draft source counts the answers: none with no answer, then 1 answer, then 2 answers', async () => {
  const { questionView } = await held()
  expect(questionView(fresh()).draft.source).toBeNull()
  expect(questionView(fresh([STORE, CHECKS], { picks: { 0: ['session file'] } })).draft.source).toBe('Source: 1 answer')
  expect(questionView(fresh([STORE, CHECKS], { picks: { 0: ['session file'], 1: ['Unit'] } })).draft.source).toBe('Source: 2 answers')
})

test('the draft is lit only when every question is answered', async () => {
  const { questionView } = await held()
  expect(questionView(fresh()).draft.lit).toBe(false)
  expect(questionView(fresh([STORE, CHECKS], { picks: { 0: ['session file'] } })).draft.lit).toBe(false)
  expect(questionView(fresh([STORE, CHECKS], { picks: { 0: ['session file'] }, other: { 1: 'Smoke' } })).draft.lit).toBe(true)
})

test('the notice of the view is the notice of the held call', async () => {
  const { questionView } = await held()
  expect(questionView(fresh()).notice).toBe('')
  expect(questionView(fresh([STORE], { notice: 'Answer each question first' })).notice).toBe('Answer each question first')
})

test('the keys are Send, which is enabled only when every question is answered, and Decline, which is always enabled', async () => {
  const { questionView } = await held()
  const dim = questionView(fresh()).keys
  expect(dim.map((k: { key: string }) => k.key)).toEqual(['s', 'd'])
  expect(dim[0]).toMatchObject({ key: 's', label: 'Send', enabled: false })
  expect(dim[1]).toMatchObject({ key: 'd', enabled: true })
  expect(typeof dim[1].label === 'string' && dim[1].label.length > 0, 'Decline has a label').toBe(true)
  const ready = questionView(fresh([STORE, CHECKS], { picks: { 0: ['session file'], 1: ['Unit'] } })).keys
  expect(ready[0]).toMatchObject({ key: 's', label: 'Send', enabled: true })
  expect(ready[1].enabled).toBe(true)
})

test('questionView does not change its input', async () => {
  const { questionView } = await held()
  const h = fresh([STORE, CHECKS], { picks: { 1: ['Unit'] }, other: { 0: 'Redis' } })
  const snapshot = structuredClone(h)
  questionView(h)
  expect(h).toEqual(snapshot)
})

// ---- the golden question reading -----------------------------------------------------------

test('the golden question-stop reading: picking Postgres gives its answer and the draft text of expected.draft', async () => {
  const { answerOf, heldAfter, questionView, allAnswered } = await held()
  const golden = loadGolden().find((g) => g.name === 'question-stop')
  expect(golden, 'the golden file question-stop exists').toBeDefined()
  const r = (golden as NonNullable<typeof golden>).reading
  const start = fresh(r.questions, { toolUseId: r.toolUseId })
  expect(allAnswered(start)).toBe(false)
  const picked = heldAfter(start, { kind: 'pick', i: 0, label: 'Postgres' })
  expect(allAnswered(picked)).toBe(true)
  expect(answerOf(picked)).toEqual({ questions: r.questions, answers: { 'Which database?': 'Postgres' } })
  const view = questionView(picked)
  expect(view.draft.text, 'the draft text equals the golden draft').toBe((golden as NonNullable<typeof golden>).expected.draft.text)
  expect(view.draft.lit).toBe(true)
  expect(view.questions[0]).toMatchObject({ no: 1, text: 'Which database?', header: 'Database', several: false })
  expect(view.questions[0].options.map((o: { marker: string }) => o.marker)).toEqual(['[•]', '[ ]'])
})
