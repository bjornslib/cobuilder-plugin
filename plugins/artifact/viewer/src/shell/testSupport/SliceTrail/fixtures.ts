import type { DesignRecords } from "@/data/bundle";
import type { RecordIndex } from "@/data/types";

import { EMPTY_ENTITIES, EMPTY_JOINS } from "../emptyIndex";

export const WORK = "trail-work";
export const EPIC_TITLE = "Epic one title";
export const OPEN_MARKER = "MARKER-OPEN-RUBRIC-LINE";
export const CLOSED_MARKER = "MARKER-CLOSED-RUBRIC-LINE";
export const HIDDEN = "Hidden until the slice closes.";
export const NOT_RECORDED = "not recorded";
export const SOURCE_CELL = "About 0.5 h for Stage 2 (Bjorn, 11 December 2026)";

const SLICES = [
  { n: 1, title: "First slice", state: "completed", score: "0.90", attempts: 2 },
  { n: 2, title: "Second slice", state: "planned", score: "—", attempts: 0 },
  { n: 3, title: "Third slice", state: "completed", score: "0.95", attempts: 1 },
  { n: 4, title: "Fourth slice", state: "completed", score: "0.92", attempts: 1 },
].map((s) => ({ ...s, id: `${WORK}/${s.n}`, feature: WORK, ends_with: `Ends with of slice ${s.n}` }));

const row = (kind: string, text: string, hours: number | null) => ({ kind, text, hours });

const HOURS = [
  {
    id: `${WORK}/1`,
    feature_slug: WORK,
    n: 1,
    source_path: "docs/plans/trail-work/slice-reports/N1.md",
    human: [row("Human hours (Bjorn)", SOURCE_CELL, 0.5)],
    ai: [
      row("AI hours, attempt 1", "About 0.4 (estimate)", 0.4),
      row("AI hours, fixes", "About 0.3 (estimate)", 0.3),
      row("AI hours, attempt 2", "About 1.0 (estimate)", 1.0),
    ],
    human_total: 0.5,
    ai_total: 1.7,
  },
  {
    id: `${WORK}/4`,
    feature_slug: WORK,
    n: 4,
    source_path: "docs/plans/trail-work/slice-reports/N4.md",
    human: [row("Human hours (Bjorn)", "Not yet given by Bjorn", null)],
    ai: [row("AI hours, attempt 1", "About 0.6 (estimate)", 0.6)],
    human_total: null,
    ai_total: 0.6,
  },
];

export const PLAIN_TITLE = "Slice 3 — Plain rubric title";
export const PLAIN_MARKER = "MARKER-PLAIN-BODY-LINE";

const rubric = (n: number, marker: string) => ({
  id: `${WORK}/${n}`,
  feature_slug: WORK,
  n,
  title: `Slice ${n} — Rubric title ${n}`,
  body_md: `# Rubric: Slice ${n}\n\n${marker}\n\n## Criterion one\n\nThe work meets the criterion.\n`,
  source_path: `.cobuilder/rubrics/${WORK}/slice-${n}.md`,
});

const GATES = [
  { n: "1", name: "Product", state: "APPROVED 2026-09-01" },
  { n: "2", name: "Architecture", state: "APPROVED 2026-09-02" },
  { n: "2b", name: "Interaction design", state: "n/a (no UI)" },
  { n: "4", name: "Slice plan, epic designs, and rubrics", state: "APPROVED 2026-09-03" },
];

export const SLICE_ONE = SLICES[0];
export const GATE_ROWS = GATES;

export const INDEX = {
  schema_version: "1.6",
  sources: { git_head: "0123456789abcdef", trees: {} },
  entities: {
    ...EMPTY_ENTITIES,
    design: [{ id: WORK, name: WORK, outcome: "The trail shows.", stage: "approved" }],
    epic: [
      { id: `${WORK}/E1`, design: WORK, epic_id: "E1", branch: null, pr: null, state: "planned", note: null, title: EPIC_TITLE },
    ],
    slice: SLICES,
    rubric: [
      rubric(1, CLOSED_MARKER),
      rubric(2, OPEN_MARKER),
      { ...rubric(3, PLAIN_MARKER), title: PLAIN_TITLE, body_md: `${PLAIN_MARKER}\n\nA body with no heading.\n` },
      rubric(4, CLOSED_MARKER),
    ],
    slice_hours: HOURS,
  },
  joins: {
    ...EMPTY_JOINS,
    slice_to_epic: Object.fromEntries(SLICES.map((s) => [s.id, `${WORK}/E1`])),
    feature_gates: { [WORK]: GATES },
  },
} as unknown as RecordIndex;

export const DESIGNS = {
  [WORK]: { goal: { name: WORK, title: "The trail", outcome: "The trail shows.", stage: "approved", epics: [] } },
} as unknown as DesignRecords;

export function installRecords(): void {
  window.INDEX = INDEX;
  window.DESIGNS = DESIGNS;
  (window as unknown as Record<string, unknown>).ADRS = {};
}
