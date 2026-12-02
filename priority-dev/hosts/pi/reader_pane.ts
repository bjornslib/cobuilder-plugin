// The reader pane of the Pi package: layout C of IxD 6.1, drawn as text lines, plus the overlay open call and the fallback surface.
// Every word of a card comes from the core (cardView and the plain names). This file only lays the rows out.
import type { ExtensionContext } from '@earendil-works/pi-coding-agent'
import { bandLine, cardView, sourceOf, stepBody } from './core/cards_generation/card_view'
import type { CardView } from './core/cards_generation/card_view'
import { abstainName, briefName, priorityName, statusName } from './core/cards_generation/plain_names'
import type { Act, Mark, Reading } from './core/cards_generation/reading'
import { box, para, row, rule } from './pane_text'
import type { Line, Seg } from './pane_text'
import { showSummary } from './reader_status'

// The part of a step that the pane reads. The core types a step as a plain record.
type StepQuestion = { ask: string; options: { label: string }[]; multi_select?: boolean; free_text?: boolean }
type Step = Record<string, unknown> & { kind: string; detail?: { role?: string; questions?: StepQuestion[] } }

export type PaneModel = { on: boolean; readings: Reading[]; marks: Record<number, Mark>; act: Act; running: boolean; stale: boolean; nextN: number; frame: number }
export type PaneState = { focusedRow: number; scrollOffset: number; focused: boolean; visible: boolean }
export type PaneActions = { unfocus(): void; hide(): void }
export type PaneComponent = { render(width: number): string[]; handleInput(data: string): void; invalidate(): void; visible(): boolean; capturesViewportInput: true }
// Pi gives hide(), unfocus(), and focus(). OMP gives close() only.
export type OverlayHandle = { hide?(): void; unfocus?(): void; focus?(): void; close?(): void }
export type ReaderPane = { component: PaneComponent; state: PaneState }

export const PANE_COLUMNS = 60
// The running indicator moves once each FRAME_MS while a reading runs.
export const FRAME_MS = 120
const FRAMES = [...'⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏']
const PAGE = 10
// The header and the key row never scroll. The bottom border closes the pane under the body.
const FIXED_TOP = 2
const MIN_COLUMNS = 80

const hhmm = (at: string) => `${String(new Date(at).getHours()).padStart(2, '0')}:${String(new Date(at).getMinutes()).padStart(2, '0')}`
const isDecide = (step: Step) => step.kind === 'ask_human' && step.detail?.role === 'decide'

function headerLine(m: PaneModel): Line {
  const n = m.readings.length
  const running: Line = m.running ? [['  '], [`${FRAMES[m.frame % FRAMES.length]} running…`, 'yellow']] : []
  return [['Priority reader', 'bold'], ['  '], m.on ? ['● on', 'green'] : ['○ off', 'dim'], ['  '], [`${n} reading${n === 1 ? '' : 's'}`, 'dim'], ...running]
}

const IDLE_KEYS: CardView['keys'] = [{ key: 'r', label: 'Right', enabled: false }, { key: 'w', label: 'Wrong', enabled: false }]

const keyLine = (keys: CardView['keys']): Line => keys.flatMap((k, i): Line => [...(i ? [['  '] as Seg] : []), [`${k.key} ${k.label}`, k.enabled ? '' : 'dim']])

// A dim label, then one dim row per item. A missing or empty list draws nothing.
const list = (title: string, items: string[] | undefined, w: number): Line[] =>
  Array.isArray(items) && items.length ? [...para(title, w, 'dim'), ...items.flatMap((text) => para(`· ${text}`, w, 'dim'))] : []

function summaryBox(r: Reading, closed: boolean, w: number): Line[] {
  if (closed) return para('▸ Agent completed', w, 'dim')
  const inner = w - 4
  const body = r.digest ? `${r.digest.ran} ${r.digest.result}` : r.stop_kind === 'question' ? 'A question for you' : r.digestAbstain ? `No digest: ${r.digestAbstain.reason}` : 'No digest for this stop'
  const previous = r.brief === 'digest-previous' ? para(briefName(r.brief), inner, 'dim') : []
  return box('▾ Agent completed', [...previous, ...para(body, inner, r.digest ? '' : 'dim'), ...list('Decisions', r.digest?.decisions, inner)], w, '')
}

function titleLine(v: CardView, w: number): Line[] {
  const parts = [`#${v.n} ${hhmm(v.at)}`, v.head.priority, v.head.status, v.head.needsYou ? 'needs you' : '', v.head.scoreTag]
  return para(parts.filter(Boolean).join('  '), w, v.state === 'failed' ? 'red' : 'bold')
}

// The questions of a decide step. Its picks and typed answers arrive with the selection keys of slice 13.
function decideRows(s: Step, i: number, head: string, act: Act, w: number): Line[] {
  const questions = (s.detail?.questions ?? []).flatMap((q, j) => {
    const key = `${i}.${j}`
    const mark = q.multi_select ? '[x]' : '[•]'
    const options = q.options.map((o) => `${(act.picks[key] ?? []).includes(o.label) ? mark : '[ ]'} ${o.label}`).join('   ')
    return [...para(`"${q.ask}"`, w, 'yellow', 4), ...para(options, w, '', 4), ...(q.free_text ? para(`Other: ${act.other[key] || 'o to type'}`, w, 'dim', 4) : [])]
  })
  return [...para(head, w, 'bold', 4), ...questions]
}

function stepRows(s: Step, v: CardView['steps'][number], act: Act, w: number, live: boolean): Line[] {
  const head = `${v.no}. ${v.text}`
  const body = stepBody(s)
  if (!v.sendable) return para(`[-] ${head}${live && s.kind === 'interrupt' ? ' (no target at a stop)' : body ? ` · ${body}` : ''}`, w, 'dim')
  if (isDecide(s)) return decideRows(s, v.i, head, act, w)
  const inner = v.selected ? w - 4 : w
  const lines = [...para(`${v.selected ? '[x]' : '[ ]'} ${head}`, inner), ...(body ? para(body, inner, v.selected ? '' : 'dim', 4) : [])]
  return v.selected ? box('', lines, w, 'cyan') : lines
}

function draftRows(view: CardView, r: Reading, act: Act, w: number, stale: boolean): Line[] {
  if (!view.draft) return []
  const lit = Boolean(view.draft.text) && !stale
  const footer = sourceOf(r.result?.steps ?? [], view.draft.steps)
  const body = [...para(view.draft.text || 'Provide your response', w - 4, lit ? '' : 'dim'), ...(footer ? para(footer, w - 4, 'dim') : []), ...(act.notice ? para(act.notice, w - 4, 'red') : [])]
  return box('▸ WHAT WILL BE SENT', body, w, lit ? 'cyan' : 'dim')
}

function resultWords(r: Reading): string {
  if (r.state === 'failed') return 'failed'
  if (r.result?.abstain) return `abstain · ${abstainName(r.result.abstain.reason)}`
  return `${r.result?.status ? statusName(r.result.status) : '-'} ${r.result?.priority ? priorityName(r.result.priority) : ''}`.trim()
}

// The older readings, newest first, each with its verdict glyph at the right edge.
function historyRows(older: Reading[], marks: Record<number, Mark>, w: number): Line[] {
  if (!older.length) return []
  const glyph = (m?: Mark) => (m?.verdict === 'right' ? '✓' : m?.verdict === 'wrong' ? '✗' : '-')
  const rows = older.map((r): Line => {
    const text = `#${r.n} ${hhmm(r.at)} ${r.stop_kind === 'question' ? 'Question ' : ''}${resultWords(r)}`
    return [[`${[...text].slice(0, w - 2).join('').padEnd(w - 1)}${glyph(marks[r.n])}`]]
  })
  return [[['History', 'dim']], ...rows]
}

// The reading that the card shows: the one that `act.open` names, or the newest.
type Current = { shown: Reading; live: boolean; mark: Mark | undefined; view: CardView }

function current(m: PaneModel): Current | null {
  const newest = m.readings.at(-1)
  if (!newest) return null
  const shown = m.readings.find((r) => r.n === m.act.open) ?? newest
  const live = shown.n === newest.n
  return { shown, live, mark: m.marks[shown.n], view: cardView(shown, m.act, m.marks[shown.n], live) }
}

function bodyLines(m: PaneModel, now: Current | null, w: number): Line[] {
  if (!now) return para(m.on ? 'No reading yet. The next stop starts one.' : 'The reader is off. Run /priority-on to read each stop.', w, 'dim')
  const { shown, live, mark, view } = now
  const steps = (shown.result?.steps ?? []) as Step[]
  const decide = steps.findIndex(isDecide)
  const open = list('Open items', view.digest?.openItems, w)
  const rows = steps.flatMap((s, i) => [...(i === decide ? open : []), ...(view.steps[i]?.no === null ? [] : stepRows(s, view.steps[i] as CardView['steps'][number], m.act, w, live))])
  return [
    ...(m.stale ? para(`Reading stop #${m.nextN}…`, w, 'dim') : []),
    ...summaryBox(shown, m.act.summaryClosed, w),
    ...titleLine(view, w),
    ...(live && steps.some((s) => s.kind !== 'notify') ? para('Proposed steps (1–9 to select)', w, 'dim') : []),
    ...rows,
    ...(decide < 0 ? open : []),
    ...draftRows(view, shown, m.act, w, m.stale),
    ...historyRows(m.readings.filter((r) => r.n !== shown.n).reverse(), m.marks, w),
    ...para(`Note: ${mark?.note || 'n to write'}`, w, 'dim'),
  ]
}

// The whole pane as lines: the header and the key row, then the body from the scroll offset, then the bottom border.
export function paneLines(model: PaneModel, state: PaneState, width: number): string[] {
  const now = current(model)
  // A stale card draws dim, and so does the key row above it.
  const fade = (line: Line): Line => (model.stale ? line.map(([text]): Seg => [text, 'dim']) : line)
  const body = bodyLines(model, now, width - 4).map(fade).slice(state.scrollOffset)
  return [
    rule('╭', '╮', headerLine(model), width, state.focused),
    row(fade(keyLine(now ? now.view.keys : IDLE_KEYS)), width, state.focused),
    ...body.map((line) => row(line, width, state.focused)),
    rule('╰', '╯', [], width, state.focused),
  ]
}

const ESC = '\x1b'
const PGUP = '\x1b[5~'
const PGDN = '\x1b[6~'

// What the open overlay needs to redraw. The newest open call of a pane owns the link.
const links = new WeakMap<ReaderPane, { redraw(): void }>()

export function redraw(pane: ReaderPane): void {
  links.get(pane)?.redraw()
}

export function createReaderPane(d: { model(): PaneModel; actions: PaneActions; columns(): number }): ReaderPane {
  const state: PaneState = { focusedRow: 0, scrollOffset: 0, focused: false, visible: true }
  const bodyRows = () => paneLines(d.model(), { ...state, scrollOffset: 0 }, d.columns()).length - FIXED_TOP - 1
  const component: PaneComponent = {
    render: (width) => paneLines(d.model(), { ...state }, width),
    handleInput(data) {
      if (data === ESC) return state.focused ? d.actions.unfocus() : d.actions.hide()
      if (data === PGUP) state.scrollOffset = Math.max(0, state.scrollOffset - PAGE)
      if (data === PGDN) state.scrollOffset = Math.min(state.scrollOffset + PAGE, Math.max(0, bodyRows() - 1))
    },
    invalidate() {},
    visible: () => state.visible,
    capturesViewportInput: true,
  }
  return { component, state }
}

// Opens the pane as an overlay at the right and resolves with the host handle, not when the pane closes.
// A host that gives no handle (RPC mode) resolves null, and the caller uses the fallback surface.
// OMP draws the overlay as a modal that starts focused and closes through close() (E6-host-differences.md).
export function openPane(ctx: ExtensionContext, pane: ReaderPane, focus: boolean): Promise<OverlayHandle | null> {
  const opened = Promise.withResolvers<OverlayHandle | null>()
  const link = { redraw: () => undefined as void }
  links.set(pane, link)
  const closed = ctx.ui.custom(
    (tui) => {
      link.redraw = () => tui.requestRender()
      return pane.component
    },
    {
      overlay: true,
      overlayOptions: { anchor: 'right-center', nonCapturing: true, width: PANE_COLUMNS, maxHeight: '100%', margin: 1, visible: (columns: number) => columns >= MIN_COLUMNS || pane.state.focused },
      onHandle(handle: OverlayHandle) {
        pane.state.visible = true
        pane.state.focused = focus
        if (focus) handle.focus?.()
        opened.resolve(handle)
      },
    },
  )
  const gone = () => {
    if (links.get(pane) === link) Object.assign(pane.state, { visible: false, focused: false })
    opened.resolve(null)
  }
  void Promise.resolve(closed).then(gone, gone)
  return opened.promise
}

// Read-only for now: the summary line goes above the editor, and one menu lists the steps of the newest reading.
export async function showFallback(ctx: ExtensionContext, model: PaneModel): Promise<void> {
  const now = current(model)
  if (!now) {
    await ctx.ui.select('Priority reader', [model.on ? 'No reading yet. The next stop starts one.' : 'The reader is off. Run /priority-on to read each stop.'])
    return
  }
  showSummary(ctx, now.shown)
  const rows = now.view.steps.filter((s) => s.no !== null).map((s) => `${s.sendable ? '[ ]' : '[-]'} ${s.no}. ${s.text}`)
  await ctx.ui.select(bandLine(now.shown), [...rows, 'Close'])
}
