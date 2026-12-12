// The reader pane of the Pi package: layout C of IxD 6.1, drawn as text lines, plus the overlay open call and the fallback surface.
// Every word of a card comes from the core (cardView and the plain names). This file only lays the rows out.
import type { ExtensionContext } from '@earendil-works/pi-coding-agent'
import { bandLine, sourceOf, stepBody } from '../core/cards_generation/card_view'
import type { CardView } from '../core/cards_generation/card_view'
import { abstainName, briefName, priorityName, statusName } from '../core/cards_generation/plain_names'
import type { Act, HeldQuestion, Mark, Reading } from '../core/cards_generation/reading'
import type { DialogGuard } from '../draft_sending/dialog_guard'
import { menuEntries } from '../question_hold/fallback_menu'
import type { FallbackActs } from '../question_hold/fallback_menu'
import { actKey } from './key_input'
import { pressKey } from './pane_keys'
import { current, focusedItem, historyId, isDecide, olderThan, optionId, otherId, stepId } from './pane_model'
import type { Current, PaneActions, PaneModel, PaneState, Step } from './pane_model'
import { box, para, row, rule } from './pane_text'
import type { Line, Seg } from './pane_text'
import { focusedHeld, questionCard, questionKeyLine } from '../question_hold/question_pane'
import { drawBand } from './reader_status'

// `focused` is Pi's focus flag. Pi sets it on each focus change, and it reads and writes the same pane state as the keys.
// handleMouse answers { focus: true } to a left press, and Pi then moves the keyboard focus to the pane.
export type MouseEvent = { type: string; button: string }
export type PaneComponent = {
  render(width: number): string[]
  handleInput(data: string): void
  handleMouse(event: MouseEvent): { focus: true } | undefined
  focused: boolean
  invalidate(): void
  visible(): boolean
  capturesViewportInput: true
}
// Pi gives hide(), unfocus(), and focus(). OMP gives close() only.
export type OverlayHandle = { hide?(): void; unfocus?(): void; focus?(): void; close?(): void; isFocused?(): boolean }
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
// The mark of the focused row. Only the focused pane draws it.
const cursor = (on: boolean) => (on ? '› ' : '')

function headerLine(m: PaneModel): Line {
  const n = m.readings.length
  // The reading of a held question shows `ready` in place of the moving indicator (IxD 3.3).
  const running: Line = !m.running ? [] : m.held ? [['  '], ['ready', 'green']] : [['  '], [`${FRAMES[m.frame % FRAMES.length]} running…`, 'yellow']]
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

// The questions of a decide step: one row for each option, then the Other row. `at` is the id of the focused row.
function decideRows(s: Step, i: number, head: string, act: Act, w: number, at: string | undefined): Line[] {
  const questions = (s.detail?.questions ?? []).flatMap((q, j) => {
    const key = `${i}.${j}`
    const mark = q.multi_select ? '[x]' : '[•]'
    const options = q.options.flatMap((o) => para(`${cursor(at === optionId(key, o.label))}${(act.picks[key] ?? []).includes(o.label) ? mark : '[ ]'} ${o.label}`, w, '', 4))
    const other = q.free_text ? para(`${cursor(at === otherId(key))}Other: ${act.other[key] || 'o to type'}`, w, 'dim', 4) : []
    return [...para(`"${q.ask}"`, w, 'yellow', 4), ...options, ...other]
  })
  return [...para(head, w, 'bold', 4), ...questions]
}

function stepRows(s: Step, v: CardView['steps'][number], act: Act, w: number, live: boolean, at: string | undefined): Line[] {
  const head = `${v.no}. ${v.text}`
  const body = stepBody(s)
  if (!v.sendable) return para(`[-] ${head}${live && s.kind === 'interrupt' ? ' (no target at a stop)' : body ? ` · ${body}` : ''}`, w, 'dim')
  if (isDecide(s)) return decideRows(s, v.i, head, act, w, at)
  const inner = v.selected ? w - 4 : w
  const lines = [...para(`${cursor(at === stepId(v.i))}${v.selected ? '[x]' : '[ ]'} ${head}`, inner), ...(body ? para(body, inner, v.selected ? '' : 'dim', 4) : [])]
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
function historyRows(older: Reading[], marks: Record<number, Mark>, w: number, at: string | undefined): Line[] {
  if (!older.length) return []
  const glyph = (m?: Mark) => (m?.verdict === 'right' ? '✓' : m?.verdict === 'wrong' ? '✗' : '-')
  const rows = older.map((r): Line => {
    const text = `${cursor(at === historyId(r.n))}#${r.n} ${hhmm(r.at)} ${r.stop_kind === 'question' ? 'Question ' : ''}${resultWords(r)}`
    return [[`${[...text].slice(0, w - 2).join('').padEnd(w - 1)}${glyph(marks[r.n])}`]]
  })
  return [[['History', 'dim']], ...rows]
}

// The reading of the held call fills in under its card. Every other reading is in the History.
function heldLines(m: PaneModel, held: HeldQuestion, w: number, at: string | undefined): Line[] {
  const own = m.readings.find((r) => r.stop_kind === 'question' && r.toolUseId === held.toolUseId)
  const summary = !own ? [] : own.state === 'failed' ? para(`Reading #${own.n} failed.`, w, 'red') : summaryBox(own, m.act.summaryClosed, w)
  return [...questionCard(held, w, at), ...summary, ...historyRows(own ? olderThan(m, own) : [...m.readings].reverse(), m.marks, w, at)]
}

function bodyLines(m: PaneModel, now: Current | null, w: number, at: string | undefined): Line[] {
  if (m.held) return heldLines(m, m.held, w, at)
  if (!now) return para(m.on ? 'No reading yet. The next stop starts one.' : 'The reader is off. Run /priority-on to read each stop.', w, 'dim')
  const { shown, live, mark, view } = now
  const steps = (shown.result?.steps ?? []) as Step[]
  const decide = steps.findIndex(isDecide)
  const open = list('Open items', view.digest?.openItems, w)
  const rows = steps.flatMap((s, i) => [...(i === decide ? open : []), ...(view.steps[i]?.no === null ? [] : stepRows(s, view.steps[i] as CardView['steps'][number], m.act, w, live, at))])
  return [
    ...(m.stale ? para(`Reading stop #${m.nextN}…`, w, 'dim') : []),
    ...summaryBox(shown, m.act.summaryClosed, w),
    ...titleLine(view, w),
    ...(live && steps.some((s) => s.kind !== 'notify') ? para('Proposed steps (1–9 to select)', w, 'dim') : []),
    ...rows,
    ...(decide < 0 ? open : []),
    ...draftRows(view, shown, m.act, w, m.stale),
    ...historyRows(olderThan(m, shown), m.marks, w, at),
    ...para(`Note: ${mark?.note || 'n to write'}`, w, 'dim'),
  ]
}

// The whole pane as lines: the header and the key row, then the body from the scroll offset, then the bottom border.
// The caller gives the hint for the bottom border: the one move that applies now.
export function paneLines(model: PaneModel, state: PaneState, width: number, hint = ''): string[] {
  // A held question draws its own card, and no stale row: the reading of that call is not behind a prompt.
  const m = model.held ? { ...model, stale: false } : model
  const now = current(m)
  // A stale card draws dim, and so does the key row above it. A held question keeps the frame lit, because it waits for the person.
  const fade = (line: Line): Line => (m.stale ? line.map(([text]): Seg => [text, 'dim']) : line)
  const lit = state.focused || Boolean(m.held)
  const at = !state.focused ? undefined : m.held ? focusedHeld(m.held, state.focusedRow) : focusedItem(m, state)?.id
  const keys = m.held ? questionKeyLine(m.held) : keyLine(now ? now.view.keys : IDLE_KEYS)
  const body = bodyLines(m, now, width - 4, at).map(fade).slice(state.scrollOffset)
  return [
    rule('╭', '╮', headerLine(m), width, lit),
    row(fade(keys), width, lit),
    ...body.map((line) => row(line, width, lit)),
    rule('╰', '╯', hint ? [[hint, 'dim']] : [], width, lit),
  ]
}

// What the open overlay needs to redraw. The newest open call of a pane owns the link.
const links = new WeakMap<ReaderPane, { redraw(): void; handle?: OverlayHandle }>()

export function redraw(pane: ReaderPane): void {
  links.get(pane)?.redraw()
}

export function createReaderPane(d: { model(): PaneModel; actions: PaneActions; columns(): number; hint?(focused: boolean): string; dialog?: DialogGuard }): ReaderPane {
  const state: PaneState = { focusedRow: 0, scrollOffset: 0, focused: false, visible: true }
  const bodyRows = () => paneLines(d.model(), { ...state, scrollOffset: 0 }, d.columns()).length - FIXED_TOP - 1
  const pane: ReaderPane = {
    state,
    component: {
      render: (width) => paneLines(d.model(), { ...state }, width, d.hint?.(state.focused)),
      handleInput(data) {
        // Esc acts on a press only, so one press never unfocuses and then hides. A release never acts (Pi drops it, OMP does not).
        const key = actKey(data)
        if (key === 'escape') return state.focused ? d.actions.unfocus() : d.actions.hide()
        if (key === 'pageUp') state.scrollOffset = Math.max(0, state.scrollOffset - PAGE)
        else if (key === 'pageDown') state.scrollOffset = Math.min(state.scrollOffset + PAGE, Math.max(0, bodyRows() - 1))
        else pressKey(data, d.model(), state, d.actions)
        redraw(pane)
      },
      handleMouse(event) {
        if (event.type !== 'press' || event.button !== 'left') return undefined
        state.focused = true
        redraw(pane)
        return { focus: true }
      },
      get focused() {
        return state.focused
      },
      set focused(on: boolean) {
        const lost = state.focused && !on
        state.focused = on
        // Pi keeps an overlay focus restore, so the next key would give the focus back. One deferred unfocus() clears it.
        // The pane's own unfocus and hide paths clear state.focused first, so only a focus that the host took gets here.
        // Pi also takes the focus for a dialog of the pane itself, and the restore must stay then.
        if (lost && !d.dialog?.open) queueMicrotask(() => { const h = links.get(pane)?.handle; if (!d.dialog?.open && h?.isFocused?.() === false) h.unfocus?.() })
        redraw(pane)
      },
      invalidate() {},
      visible: () => state.visible,
      capturesViewportInput: true,
    },
  }
  return pane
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
        link.handle = handle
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

// The short line of the newest reading goes in the notify band, and one menu lists the steps of that reading.
// With `acts` the menu opens again after each pick, so the person selects, marks, and sends from it. Without, it is read-only.
export async function showFallback(ctx: ExtensionContext, model: PaneModel, acts?: FallbackActs): Promise<void> {
  for (let m = model; ; m = acts?.model() ?? m) {
    const now = current(m)
    if (!now) {
      await ctx.ui.select('Priority reader', [m.on ? 'No reading yet. The next stop starts one.' : 'The reader is off. Run /priority-on to read each stop.'])
      return
    }
    drawBand(ctx, now.shown, { paneOpen: false, notes: true })
    const entries = menuEntries(ctx, acts, now)
    const picked = await ctx.ui.select(bandLine(now.shown), entries.map((e) => e.label))
    const chosen = entries.find((e) => e.label === picked)
    if (!acts || !chosen?.run) return
    await chosen.run()
    const notice = acts.model().act.notice
    if (notice) ctx.ui.notify(notice, 'info')
    else if (chosen.closes) return
  }
}
