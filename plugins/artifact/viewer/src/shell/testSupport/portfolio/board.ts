import type { RecordIndex } from "@/data/types";
import { OK_PORTFOLIO } from "@/data/testSupport/portfolio/index";
import { BOARD_DESIGNS, EPIC_BOARD_INDEX } from "../board/fixtures";

export { BOARD_DESIGNS };

export const SCOPED_NAME = "awams-pov";
export const SCOPED_HASH = `#/board?portfolio=${SCOPED_NAME}`;
export const SCOPED_DESIGN_IDS: ReadonlySet<string> = new Set(["alpha", "beta", "gamma", "delta"]);
export const SLICE_TITLE = "Zebra handoff";
export const INVALID_NAME = "legacy-sn";
export const INVALID_REASON = "the program beta sits in two portfolios";
export const LABELS = ["Planned", "In progress", "Done", "Unknown", "Cut"];

const NO_SLICES = OK_PORTFOLIO.epics[0].slices;
const idle = Object.fromEntries(Object.keys(NO_SLICES).map((state) => [state, 0]));
const epic = (id: string, state: string, more: { marks?: string[]; evidence?: string } = {}) =>
  ({ id, member: id.split("/")[0], state, board_state: state, marks: more.marks ?? [], evidence: more.evidence ?? "tracker", slices: idle });
const member = (program: string, stage: string | null) =>
  ({ program, stage, stage_source: "tracker", left: null, counts_as: null, slices: idle });
const slice = { id: "beta/6", epic: "E3", member: "beta", n: 6, title: SLICE_TITLE, state: "planned", marks: [], evidence: "tracker" };

export const FIVE_COLUMN_EPICS = [
  epic("beta/E1", "merged"),
  epic("beta/E2", "in progress"),
  epic("beta/E3", "planned"),
  epic("beta/E4", "cut"),
  epic("gamma/E1", "validated"),
  epic("delta/E1", "merged by pull request"),
  epic("plan-only/E9", "integrated", { marks: ["integrated"], evidence: "integration branch" }),
  epic("plan-only/E10", "unknown", { marks: ["tracker unreadable"], evidence: "none" }),
];

export const EXPECTED_COLUMNS: Record<string, string[]> = {
  "Planned": ["beta/E3"],
  "In progress": ["beta/E2", "gamma/E1", "plan-only/E9"],
  "Done": ["beta/E1", "delta/E1"],
  "Unknown": ["plan-only/E10"],
  "Cut": ["beta/E4"],
};

const MEMBERS = [member("beta", "build"), member("gamma", "review"), member("delta", "shipped"), member("plan-only", null)];
const base = { ...OK_PORTFOLIO, id: SCOPED_NAME, name: SCOPED_NAME, members: MEMBERS, slices: [slice] };
const counted = (epics: typeof FIVE_COLUMN_EPICS) => ({ ...base, epics });

export const FIVE_COLUMN_PORTFOLIO = counted(FIVE_COLUMN_EPICS);
export const NO_UNKNOWN_NO_CUT_PORTFOLIO = counted(FIVE_COLUMN_EPICS.filter((one) => !["unknown", "cut"].includes(one.state)));
export const INVALID_SCOPED_PORTFOLIO = {
  ...base,
  id: INVALID_NAME,
  name: INVALID_NAME,
  status: "invalid",
  reason: INVALID_REASON,
  members: [],
  epics: [],
  slices: [],
  totals: null,
  score: null,
  hours: null,
};

const FOLD_WORDS: Record<string, string> = {
  "beta/E1": "merged",
  "beta/E2": "in progress",
  "beta/E3": "planned",
  "beta/E4": "cut",
  "gamma/E1": "validated",
  "delta/E1": "merged by pull request",
};

export function indexWith(portfolios: unknown[]): RecordIndex {
  const { entities, joins } = EPIC_BOARD_INDEX;
  return {
    ...EPIC_BOARD_INDEX,
    schema_version: "1.7",
    entities: { ...entities, portfolio: portfolios } as unknown as RecordIndex["entities"],
    joins: { ...joins, epic_status: { ...joins.epic_status, ...FOLD_WORDS } },
  };
}

export const FIVE_COLUMN_INDEX = indexWith([FIVE_COLUMN_PORTFOLIO, INVALID_SCOPED_PORTFOLIO]);
export const NO_UNKNOWN_NO_CUT_INDEX = indexWith([NO_UNKNOWN_NO_CUT_PORTFOLIO]);
