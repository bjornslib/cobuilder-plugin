import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'vitest'

// Slice 4 is a live-run record, not code. These checks pin its structure: four
// answers, each quoting lines that exist verbatim in the committed evidence
// files. They never check the wording of an answer.

const PROBE_DIR = fileURLToPath(new URL('..', import.meta.url))
const RECORD = 'probe-record.md'
const PI_LOG = 'records/pi-probe.jsonl'
const OMP_LOG = 'records/omp-probe.jsonl'
const PI_PANE = 'records/pi-pane.txt'
const OMP_PANE = 'records/omp-pane.txt'
const OMP_HEAD = 'records/omp-session-head.json'
const PI_LONG_HOLD_LOG = 'records/pi-probe-long-hold.jsonl'
const PI_LONG_HOLD_PANE = 'records/pi-pane-long-hold.txt'
const EVIDENCE = [PI_LOG, OMP_LOG, PI_PANE, OMP_PANE, OMP_HEAD, PI_LONG_HOLD_LOG, PI_LONG_HOLD_PANE]

type JsonLine = { text: string; fields: Record<string, unknown> }
type Section = { heading: string; lines: string[] }
type HostLog = { path: string; lines: JsonLine[] }
type MarkdownFile = { text: string; sections: Section[] }
type QuoteFilter = (quoted: JsonLine[]) => boolean

async function evidenceText(relative: string): Promise<string> {
  const text = await readFile(join(PROBE_DIR, relative), 'utf8').catch(() => undefined)
  assert.ok(
    text !== undefined,
    `${relative} must exist under priority-dev/probes/host-probe/. Slice 4 saves it from the live run.`,
  )
  return text
}

function parseObject(text: string, label: string): Record<string, unknown> {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    assert.fail(`${label} must hold one JSON object, and this does not parse: ${text}`)
  }
  assert.ok(value !== null && typeof value === 'object' && !Array.isArray(value), `${label} must hold a JSON object: ${text}`)
  return value as Record<string, unknown>
}

function probeLines(relative: string, text: string): JsonLine[] {
  const raw = text.split('\n').map((line) => line.trim()).filter((line) => line.length > 0)
  assert.ok(raw.length > 0, `${relative} must hold at least one JSON line from the live run`)
  return raw.map((line) => {
    const fields = parseObject(line, `${relative} line`)
    for (const field of ['at', 'kind', 'event']) {
      assert.ok(typeof fields[field] === 'string', `${relative} line must carry a string ${field}: ${line}`)
    }
    return { text: line, fields }
  })
}

function stripMarks(line: string): string {
  return line.trim().replace(/^>\s*/, '').replace(/^```?\s*$/, '').replace(/^`/, '').replace(/`$/, '').trim()
}

function quoteText(line: string): string | undefined {
  const candidate = stripMarks(line)
  if (!candidate.startsWith('{') || !candidate.endsWith('}')) return undefined
  const value: unknown = JSON.parse(candidate)
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? candidate : undefined
}

function sectionsOf(text: string): Section[] {
  const sections: Section[] = []
  let current: Section | undefined
  for (const line of text.split('\n')) {
    if (/^##(?!#)\s/.test(line)) {
      current = { heading: line.trim(), lines: [] }
      sections.push(current)
    } else if (current) {
      current.lines.push(line)
    }
  }
  return sections
}

async function readRecord(): Promise<MarkdownFile> {
  const text = await evidenceText(RECORD)
  return { text, sections: sectionsOf(text) }
}

async function readLog(relative: string): Promise<HostLog> {
  return { path: relative, lines: probeLines(relative, await evidenceText(relative)) }
}

function quotesFrom(section: Section, log: HostLog): JsonLine[] {
  const quoted = new Set(section.lines.map(quoteText).filter((quote): quote is string => quote !== undefined))
  return log.lines.filter((line) => quoted.has(line.text))
}

function findSection(sections: Section[], paths: string[], logs: HostLog[], wanted: QuoteFilter = () => true): Section | undefined {
  return sections.find((section) => {
    const named = paths.every((path) => section.lines.join('\n').includes(path))
    const quoted = logs.map((log) => quotesFrom(section, log))
    return named && quoted.every((lines) => lines.length > 0) && wanted(quoted.flat())
  })
}

async function ompHeadLines(): Promise<string[]> {
  const lines = (await evidenceText(OMP_HEAD)).split('\n').map((line) => line.trim()).filter(Boolean)
  assert.equal(lines.length, 1, `${OMP_HEAD} must hold exactly one line, the output of head -n 1`)
  return lines
}

test('probe-record.md holds one "## " section per probe answer and names each evidence file', async () => {
  const record = await readRecord()
  assert.ok(record.sections.length >= 4, `probe-record.md needs one "## " section for each of the four answers, found ${record.sections.length}`)
  for (const path of EVIDENCE) {
    assert.ok(record.text.includes(path), `probe-record.md must name the evidence file ${path}`)
  }
})

test('the live-run evidence files exist and hold parseable content', async () => {
  const pi = await readLog(PI_LOG)
  const omp = await readLog(OMP_LOG)
  assert.ok(pi.lines.length > 0 && omp.lines.length > 0, 'both host logs must hold lines from a live session')
  for (const capture of [PI_PANE, OMP_PANE]) {
    const lines = (await evidenceText(capture)).split('\n').map((line) => line.trim()).filter((line) => line.length >= 10)
    assert.ok(lines.length > 0, `${capture} must hold the screen of the host with the pane open`)
  }
  const [head] = await ompHeadLines()
  parseObject(head, OMP_HEAD)
})

test('the stop-event answer quotes a stop line from each host log', async () => {
  const pi = await readLog(PI_LOG)
  const omp = await readLog(OMP_LOG)
  const { sections } = await readRecord()
  const stopFired = [pi, omp].some((log) => log.lines.some((line) => line.fields.kind === 'stop'))
  const wantsStop: QuoteFilter = (quoted) => quoted.some((line) => line.fields.kind === 'stop')
  const section = findSection(sections, [PI_LOG, OMP_LOG], [pi, omp], stopFired ? wantsStop : undefined)
  assert.ok(section, `one section must name ${PI_LOG} and ${OMP_LOG} and quote a line from each: the stop-event answer`)
  for (const log of [pi, omp]) {
    const fired = log.lines.filter((line) => line.fields.kind === 'stop')
    if (fired.length === 0) continue
    assert.ok(quotesFrom(section, log).some((line) => line.fields.kind === 'stop'), `the stop-event answer must quote a stop line from ${log.path}, for example ${fired[0].text}`)
  }
})

test('the pane answer quotes each capture and the pane and alt+p lines of each host', async () => {
  const pi = await readLog(PI_LOG)
  const omp = await readLog(OMP_LOG)
  const { sections } = await readRecord()
  const section = findSection(sections, [PI_LOG, OMP_LOG, PI_PANE, OMP_PANE], [pi, omp], (quoted) => quoted.some((line) => line.fields.kind === 'pane'))
  assert.ok(section, `one section must name ${PI_LOG}, ${OMP_LOG}, ${PI_PANE} and ${OMP_PANE} and quote a line from each: the pane answer`)
  for (const capture of [PI_PANE, OMP_PANE]) {
    const lines = (await evidenceText(capture)).split('\n').map((line) => line.trim()).filter((line) => line.length >= 10)
    assert.ok(section.lines.some((line) => lines.includes(stripMarks(line))), `the pane answer must quote a line of ${capture}, for example: ${lines[0]}`)
  }
  for (const log of [pi, omp]) {
    const quoted = quotesFrom(section, log)
    assert.ok(quoted.some((line) => line.fields.kind === 'pane'), `the pane answer must quote a pane line from ${log.path}, for example ${log.lines.find((line) => line.fields.kind === 'pane')?.text ?? 'none logged'}`)
    const altP = log.lines.filter((line) => line.fields.kind === 'key' && line.fields.event === 'alt+p')
    if (altP.length === 0) continue
    assert.ok(quoted.some((line) => line.fields.kind === 'key' && line.fields.event === 'alt+p'), `the pane answer must quote the alt+p key line from ${log.path}: ${altP[0].text}`)
  }
})

test('the OMP ask answer quotes the question lines of the hold', async () => {
  const omp = await readLog(OMP_LOG)
  const asked = omp.lines.filter((line) => line.fields.kind === 'question')
  assert.ok(asked.length > 0, `${OMP_LOG} must hold the question lines of the live hold, from /host-probe hold and an ask call`)
  const { sections } = await readRecord()
  const section = findSection(sections, [OMP_LOG], [omp], (quoted) => quoted.some((line) => line.fields.kind === 'question'))
  assert.ok(section, `one section must name ${OMP_LOG} and quote a question line, for example ${asked[0].text}: the OMP ask answer`)
})

test('the OMP session head answer quotes the recorded first line verbatim', async () => {
  const lines = await ompHeadLines()
  const { sections } = await readRecord()
  const section = findSection(sections, [OMP_HEAD], [])
  assert.ok(section, `one section must name ${OMP_HEAD}: the OMP session head answer`)
  assert.ok(section.lines.some((line) => stripMarks(line) === lines[0]), `the OMP session head answer must quote the recorded line verbatim: ${lines[0]}`)
})

test('every JSON line the record quotes comes verbatim from an evidence file', async () => {
  const allowed = new Set<string>()
  for (const relative of [PI_LOG, OMP_LOG, PI_LONG_HOLD_LOG]) {
    for (const line of (await readLog(relative)).lines) allowed.add(line.text)
  }
  for (const line of await ompHeadLines()) allowed.add(line)
  const record = await readRecord()
  const quoted = record.sections
    .flatMap((section) => section.lines.map(quoteText))
    .filter((quote): quote is string => quote !== undefined)
  assert.ok(quoted.length > 0, 'probe-record.md must quote the probe.jsonl lines of each answer')
  for (const quote of quoted) {
    assert.ok(allowed.has(quote), `a quoted JSON line must appear verbatim in an evidence file, not this: ${quote}`)
  }
})
