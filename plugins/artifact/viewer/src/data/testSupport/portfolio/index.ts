import type { RecordIndex } from "@/data/types";
import { BOARD_INDEX } from "@/shell/testSupport/board/fixtures";

const SEVEN = { cut: 0, merged: 0, integrated: 0, validated: 0, "in progress": 0, planned: 0, unknown: 0 };

export const OK_PORTFOLIO = {
  id: "awams-pov",
  name: "awams-pov",
  title: "AWAMS proof of value",
  outcome: "The AWAMS proof of value runs from intake to the board.",
  status: "ok",
  evidence: { tracker: "ok", reason: null, merged_pull_requests: "2026-12-10" },
  members: [
    { program: "beta", stage: "build", stage_source: "tracker", left: null, counts_as: null, slices: { ...SEVEN, merged: 3, planned: 2 } },
    { program: "plan-only", stage: null, stage_source: "goal", left: null, counts_as: null, slices: { ...SEVEN, "in progress": 1 } },
  ],
  slices: [],
  epics: [
    { id: "beta/E1", member: "beta", state: "merged", board_state: "done", marks: [], evidence: "tracker", slices: { ...SEVEN, merged: 3 } },
  ],
  totals: { slices: { ...SEVEN, merged: 3, planned: 2, "in progress": 1 }, epics: { ...SEVEN, merged: 1 } },
  score: { mean: null, lowest: null, lowest_slice: null, unscored: 0, escalated: 0 },
  hours: { human: null, ai: null, known: 0, closed: 0 },
  drift: [],
  unmatched_pull_requests: [],
  warnings: [],
};

export const INVALID_PORTFOLIO = {
  id: "legacy-sn",
  name: "legacy-sn",
  title: "Legacy service network",
  outcome: "The legacy service network reaches the old board.",
  status: "invalid",
  reason: "the program beta sits in two portfolios",
  evidence: { tracker: "none", reason: null, merged_pull_requests: null },
  members: [],
  slices: [],
  epics: [],
  totals: null,
  score: null,
  hours: null,
  drift: [],
  unmatched_pull_requests: [],
  warnings: [],
};

function withPortfolios(portfolios: unknown[], schema: string): RecordIndex {
  const entities = { ...BOARD_INDEX.entities, portfolio: portfolios } as unknown as RecordIndex["entities"];
  return { ...BOARD_INDEX, schema_version: schema, entities };
}

export const PORTFOLIO_INDEX: RecordIndex = withPortfolios([OK_PORTFOLIO, INVALID_PORTFOLIO], "1.7");

/** An index of schema 1.7 whose build found no portfolio file. */
export const EMPTY_PORTFOLIO_INDEX: RecordIndex = withPortfolios([], "1.7");

/** An index from before schema 1.7: no `entities.portfolio` key at all. */
export const OLD_INDEX: RecordIndex = { ...BOARD_INDEX, schema_version: "1.6" };

export const EMPTY_REASON = "No portfolio file exists in docs/architecture/portfolios.";
