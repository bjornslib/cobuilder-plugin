import { FIVE_COLUMN_EPICS, FIVE_COLUMN_PORTFOLIO, INVALID_SCOPED_PORTFOLIO, indexWith } from "./board";

export const SLICES_HASH = "#/board?portfolio=awams-pov&cards=slices";
export const SLICE_LABELS = ["Planned", "In progress", "Done", "Unknown", "Cut"];

type Where = [member: string, n: number, epic: string];
type What = [title: string, state: string, marks?: string[]];
const slice = ([member, n, epic]: Where, [title, state, marks = []]: What) =>
  ({ id: `${member}/${n}`, epic, member, n, title, state, marks, evidence: "tracker" });

/** The counted slices, in epic order. The epic delta/E1 holds none. */
export const SLICES = [
  slice(["beta", 1, "E1"], ["Cut the base", "merged"]),
  slice(["beta", 2, "E1"], ["Hang the door", "merged"]),
  slice(["beta", 3, "E1"], ["Rescue the gate", "merged", ["escalated"]]),
  slice(["beta", 4, "E2"], ["Wire the rail", "in progress"]),
  slice(["beta", 5, "E2"], ["Close the loop", "validated"]),
  slice(["beta", 6, "E3"], ["Zebra handoff", "planned"]),
  slice(["beta", 9, "E4"], ["Drop the idea", "cut"]),
  slice(["gamma", 1, "E1"], ["Review the pipe", "integrated", ["integrated"]]),
  slice(["plan-only", 1, "E9"], ["Map the plan", "integrated", ["integrated"]]),
  slice(["plan-only", 2, "E10"], ["Find the source", "unknown", ["tracker unreadable"]]),
];

export interface ExpectedGroup {
  member: string;
  epic: string;
  titles: string[];
}

export const EXPECTED_GROUPS: Record<string, ExpectedGroup[]> = {
  "Planned": [{ member: "beta", epic: "E3", titles: ["Zebra handoff"] }],
  "In progress": [
    { member: "beta", epic: "E1", titles: ["Rescue the gate"] },
    { member: "beta", epic: "E2", titles: ["Wire the rail", "Close the loop"] },
    { member: "gamma", epic: "E1", titles: ["Review the pipe"] },
    { member: "plan-only", epic: "E9", titles: ["Map the plan"] },
  ],
  "Done": [{ member: "beta", epic: "E1", titles: ["Cut the base", "Hang the door"] }],
  "Unknown": [{ member: "plan-only", epic: "E10", titles: ["Find the source"] }],
  "Cut": [{ member: "beta", epic: "E4", titles: ["Drop the idea"] }],
};

export const EXPECTED_SLICE_IDS: Record<string, string[]> = {
  "Planned": ["beta/6"],
  "In progress": ["beta/3", "beta/4", "beta/5", "gamma/1", "plan-only/1"],
  "Done": ["beta/1", "beta/2"],
  "Unknown": ["plan-only/2"],
  "Cut": ["beta/9"],
};

const countOf = (state: string, held: typeof SLICES) => held.filter((one) => one.state === state).length;
const totalsOf = (held: typeof SLICES) =>
  Object.fromEntries(["cut", "merged", "integrated", "validated", "in progress", "planned", "unknown"].map((state) => [state, countOf(state, held)]));

export const SLICED_PORTFOLIO = {
  ...FIVE_COLUMN_PORTFOLIO,
  slices: SLICES,
  totals: { ...FIVE_COLUMN_PORTFOLIO.totals, slices: totalsOf(SLICES) },
};

const LIVE = SLICES.filter((one) => !["unknown", "cut"].includes(one.state));
export const NO_UNKNOWN_NO_CUT_SLICED = {
  ...SLICED_PORTFOLIO,
  epics: FIVE_COLUMN_EPICS.filter((one) => !["unknown", "cut"].includes(one.state)),
  slices: LIVE,
  totals: { ...FIVE_COLUMN_PORTFOLIO.totals, slices: totalsOf(LIVE) },
};

export const SLICED_INDEX = indexWith([SLICED_PORTFOLIO, INVALID_SCOPED_PORTFOLIO]);
export const NO_UNKNOWN_NO_CUT_SLICED_INDEX = indexWith([NO_UNKNOWN_NO_CUT_SLICED]);
