export type StatusColumnKey = "planned" | "in_progress" | "done";
export type StatusShape = "circle" | "half" | "filled";

export interface StatusColumn {
  key: StatusColumnKey;
  label: string;
  shape: StatusShape;
}

export const STATUS_COLUMNS: readonly StatusColumn[] = [
  { key: "planned", label: "Planned", shape: "circle" },
  { key: "in_progress", label: "In progress", shape: "half" },
  { key: "done", label: "Done", shape: "filled" },
];

export type PortfolioColumnKey = StatusColumnKey | "unknown" | "cut";

export interface PortfolioColumn {
  key: PortfolioColumnKey;
  label: string;
  /** Null on Unknown and Cut: the scoped board adds no glyph. */
  shape: StatusShape | null;
}

export const PORTFOLIO_COLUMNS: readonly PortfolioColumn[] = [
  ...STATUS_COLUMNS,
  { key: "unknown", label: "Unknown", shape: null },
  { key: "cut", label: "Cut", shape: null },
];

export const SHAPE_GLYPH: Record<StatusShape, string> = { circle: "○", half: "◐", filled: "●" };

const PLANNED_EPIC = new Set(["unstarted", "planned"]);
const DONE_EPIC = new Set(["completed", "merged", "superseded", "merged by pull request", "cut"]);
const EPIC_STATES = new Set([
  "planned", "in progress", "validated", "integrated", "unknown", "merged", "merged by pull request", "cut",
]);
const DONE_SLICE = new Set(["completed", "skipped", "escalated"]);

export function epicColumnOf(status: string | null | undefined): StatusColumnKey {
  if (status && PLANNED_EPIC.has(status)) return "planned";
  if (status && DONE_EPIC.has(status)) return "done";
  return "in_progress";
}

/** True for one of the eight epic states of the portfolio report, the words a counted epic holds in `joins.epic_status`. */
export function isEpicState(status: string | null | undefined): boolean {
  return Boolean(status && EPIC_STATES.has(status));
}

export function isDoneSlice(state: string | null | undefined): boolean {
  return Boolean(state && DONE_SLICE.has(state));
}

export function epicStatusWord(status: string | null | undefined): string {
  return status || "no status";
}

export function sliceColumnOf(state: string | null | undefined): StatusColumnKey {
  if (state === "planned") return "planned";
  return isDoneSlice(state) ? "done" : "in_progress";
}

const PORTFOLIO_EPIC_COLUMN = new Map<string, PortfolioColumnKey>([
  ["planned", "planned"],
  ["in progress", "in_progress"],
  ["validated", "in_progress"],
  ["integrated", "in_progress"],
  ["merged", "done"],
  ["merged by pull request", "done"],
  ["unknown", "unknown"],
  ["cut", "cut"],
]);

/** The column of an epic word on the scoped board. A word that the map lacks reads In progress. */
export function portfolioColumnOf(word: string | null | undefined): PortfolioColumnKey {
  return PORTFOLIO_EPIC_COLUMN.get(word ?? "") ?? "in_progress";
}

/** The column of a slice on the scoped board. The mark `escalated` sits a slice in In progress, whatever its state. */
export function portfolioSliceColumnOf(state: string | null | undefined, marks: readonly string[]): PortfolioColumnKey {
  return marks.includes("escalated") ? "in_progress" : portfolioColumnOf(state);
}
