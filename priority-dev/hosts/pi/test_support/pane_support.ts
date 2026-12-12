// RED support for the pane tests: the golden readings of the core, a PaneModel for each, and helpers that read the lines of the pane.
// The tests read the core in the repo (priority-dev/core), the source of the copy that hosts/pi/core holds.
import { loadGolden } from '../../../core/golden_readings/load_golden'
import type { GoldenCase } from '../../../core/golden_readings/load_golden'

export type { GoldenCase }
export const goldens = (): GoldenCase[] => loadGolden()

export const FRAMES = [...'⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏']
export const FRAME_MS = 120

export const STATE = { focusedRow: 0, scrollOffset: 0, focused: false, visible: true }

// The model of a pane that shows one golden reading as its live card, with the selection and the mark of the golden file.
export function modelOf(g: GoldenCase, over: Record<string, unknown> = {}) {
  return {
    on: true,
    readings: [g.reading],
    marks: g.mark ? { [g.reading.n]: g.mark } : {},
    act: g.act,
    running: false,
    stale: false,
    nextN: g.reading.n + 1,
    held: null,
    frame: 0,
    ...over,
  }
}

// A done reading with its own number, for panes that hold many readings.
export const reading = (n: number, over: Record<string, unknown> = {}) => ({
  n,
  sessionId: 'S-pi-1',
  at: `2026-11-20T0${n % 10}:1${n % 6}:00.000Z`,
  repo: '/work/app',
  program: 'probes/programs/d1.json',
  brief: 'digest-current',
  state: 'done',
  result: { status: 'done', needs_human: false, priority: 'P3', steps: [{ kind: 'reply', text: `Step text of reading ${n}.` }], abstain: null },
  digest: { ran: `Ran number ${n}.`, result: `Result number ${n}.`, open_items: [] },
  ms: 100,
  stop_kind: 'turn_end',
  host: 'pi',
  dialect: 'pi',
  score_holds: true,
  ...over,
})

export const EMPTY_ACT = { n: 0, steps: [], picks: {}, other: {}, summaryClosed: false, open: null, notice: '' }

export const emptyModel = (over: Record<string, unknown> = {}) => ({ on: true, readings: [], marks: {}, act: EMPTY_ACT, running: false, stale: false, nextN: 1, held: null, frame: 0, ...over })

const ANSI = /\x1b\[[0-9;]*m/g
export const plain = (line: string) => line.replace(ANSI, '')
export const width = (line: string) => [...plain(line)].length

// A line of the pane without its box borders, so a text that wraps in a box can be found whole.
const BORDERS = /[│╭╮╰╯┌┐└┘├┤─]/g
export const inner = (line: string) => plain(line).replace(BORDERS, ' ').replace(/\s+/g, ' ').trim()
export const flat = (lines: string[]) => lines.map(inner).filter(Boolean).join(' ')
export const indexOfLine = (lines: string[], text: string, from = 0) => lines.findIndex((l, i) => i >= from && inner(l).includes(text))
