import { BOARD_DESIGNS } from "../board/fixtures";
import { OK_PORTFOLIO } from "@/data/testSupport/portfolio/index";
import { indexWith, SCOPED_HASH, SCOPED_NAME } from "./board";

export { BOARD_DESIGNS, SCOPED_HASH, SCOPED_NAME };

export const SLICES_HASH = `${SCOPED_HASH}&cards=slices`;
export const MARKS = ["table drift", "tracker unreadable", "closed early", "partial merge", "integrated", "escalated"];

export const TABLE_DRIFT = {
  id: "beta/4",
  table_says: "planned",
  derived: "validated",
  repair: "tracker.py regenerate-status-files beta --plans-dir docs/plans/beta",
};
export const WARNINGS = ["The pull request list holds 200 items, as many as the limit.", "The member ghost-program is unknown and counts nothing."];
export const OK_LINE = "Evidence: tracker ok. Merged pull requests: file dated 2026-12-10";
export const UNREADABLE_LINE = "Evidence: tracker unreadable (no database). Merged pull requests: no evidence file";
export const REPAIR_STEP = "tracker.py doctor";

const SEVEN = OK_PORTFOLIO.epics[0].slices;
const idle = Object.fromEntries(Object.keys(SEVEN).map((state) => [state, 0]));
const epic = (id: string, state: string, marks: string[] = []) =>
  ({ id, member: id.split("/")[0], state, board_state: state, marks, evidence: "tracker", slices: idle });
const member = (program: string) => ({ program, stage: "build", stage_source: "tracker", left: null, counts_as: null, slices: idle });
const slice = ([id, epicId]: [string, string], [title, state, marks = []]: [string, string, string[]?]) => {
  const [owner, n] = id.split("/");
  return { id, epic: epicId, member: owner, n: Number(n), title, state, marks, evidence: "tracker" };
};

export const EPICS = [
  epic("beta/E1", "merged"),
  epic("beta/E2", "in progress", ["table drift", "partial merge"]),
  epic("beta/E3", "planned", ["tracker unreadable"]),
  epic("gamma/E1", "validated", ["closed early"]),
  epic("delta/E1", "merged", ["escalated"]),
  epic("plan-only/E9", "in progress", ["integrated"]),
  epic("plan-only/E10", "unknown"),
];

export const SLICES = [
  slice(["beta/1", "E1"], ["Cut the base", "merged"]),
  slice(["beta/4", "E2"], ["Wire the rail", "validated", ["table drift", "partial merge"]]),
  slice(["beta/5", "E2"], ["Close the loop", "in progress", ["integrated"]]),
  slice(["beta/6", "E3"], ["Zebra handoff", "unknown", ["tracker unreadable"]]),
  slice(["gamma/1", "E1"], ["Review the pipe", "validated", ["closed early"]]),
  slice(["delta/1", "E1"], ["Rescue the gate", "merged", ["escalated"]]),
];

export const EXPECTED_EPIC_COLUMNS: Record<string, string[]> = {
  "Planned": ["beta/E3"],
  "In progress": ["beta/E2", "gamma/E1", "plan-only/E9"],
  "Done": ["beta/E1", "delta/E1"],
  "Unknown": ["plan-only/E10"],
  "Cut": [],
};

export const BETA_EPIC_COLUMNS: Record<string, string[]> = {
  "Planned": ["beta/E3"],
  "In progress": ["beta/E2"],
  "Done": ["beta/E1"],
  "Unknown": [],
  "Cut": [],
};

export const BETA_SLICE_COLUMNS: Record<string, number> = { "Planned": 0, "In progress": 2, "Done": 1, "Unknown": 1, "Cut": 0 };

const MEMBERS = ["beta", "gamma", "delta", "plan-only"].map(member);
const portfolio = (more: Record<string, unknown>) => ({
  ...OK_PORTFOLIO,
  id: SCOPED_NAME,
  name: SCOPED_NAME,
  members: MEMBERS,
  epics: EPICS,
  slices: SLICES,
  drift: [TABLE_DRIFT],
  warnings: WARNINGS,
  ...more,
});

const unreadable = { evidence: { tracker: "unreadable", reason: "no database", merged_pull_requests: null }, warnings: [WARNINGS[0]] };
const bare = { evidence: { tracker: "none", reason: null, merged_pull_requests: "2026-12-10" }, warnings: [] };

export const CHIPS_INDEX = indexWith([portfolio({})]);
export const UNREADABLE_INDEX = indexWith([portfolio(unreadable)]);
export const NO_TRACKER_INDEX = indexWith([portfolio(bare)]);
