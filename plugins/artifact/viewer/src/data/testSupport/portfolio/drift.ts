import type { DesignRecords } from "@/data/bundle";
import type { RecordIndex } from "@/data/types";

import { INVALID_PORTFOLIO } from "./index";
import { PAGE_DESIGNS, PAGE_INDEX, PAGE_PORTFOLIO } from "./page";

export const DEGRADED_NAME = "awams-degraded";
export const DEGRADED_TITLE = "AWAMS degraded build";
export const BARE_NAME = "awams-bare";
export const BARE_TITLE = "AWAMS bare build";

export const DEGRADED_EVIDENCE_LINE = "Evidence: tracker unreadable (no database). Merged pull requests: no evidence file";
export const BARE_EVIDENCE_LINE = "Evidence: tracker none. Merged pull requests: file dated 2026-12-10";

export const TABLE_DRIFT = {
  id: "beta/4",
  table_says: "planned",
  derived: "validated",
  repair: "tracker.py regenerate-status-files beta --plans-dir docs/plans/beta",
};
export const BEHIND_DRIFT = {
  id: "beta/5",
  table_says: "in progress",
  derived: "integrated",
  repair: "tracker.py close-slice beta/5",
};
export const WARNINGS = [
  "The pull request list holds 200 items, as many as the limit.",
  "The member ghost-program is unknown and counts nothing.",
];
export const UNMATCHED = [41, 57];
const UNMATCHED_ROWS = UNMATCHED.map((number) => ({ number, headRefName: `claude/pull-${number}`, mergedAt: "2026-12-01T00:00:00Z" }));
export const INVALID_REASON = INVALID_PORTFOLIO.reason;
export const INVALID_TITLE = INVALID_PORTFOLIO.title;

const SHARED = { members: PAGE_PORTFOLIO.members, epics: PAGE_PORTFOLIO.epics, totals: PAGE_PORTFOLIO.totals };

export const DEGRADED_PORTFOLIO = {
  ...PAGE_PORTFOLIO,
  ...SHARED,
  id: DEGRADED_NAME,
  name: DEGRADED_NAME,
  title: DEGRADED_TITLE,
  evidence: { tracker: "unreadable", reason: "no database", merged_pull_requests: null },
  drift: [TABLE_DRIFT, BEHIND_DRIFT],
  warnings: WARNINGS,
  unmatched_pull_requests: UNMATCHED_ROWS,
};

export const BARE_PORTFOLIO = {
  ...PAGE_PORTFOLIO,
  ...SHARED,
  id: BARE_NAME,
  name: BARE_NAME,
  title: BARE_TITLE,
  evidence: { tracker: "none", reason: null, merged_pull_requests: "2026-12-10" },
  drift: [],
  warnings: [],
  unmatched_pull_requests: [],
};

export const DRIFT_INDEX: RecordIndex = {
  ...PAGE_INDEX,
  entities: { ...PAGE_INDEX.entities, portfolio: [DEGRADED_PORTFOLIO, BARE_PORTFOLIO, INVALID_PORTFOLIO] } as unknown as RecordIndex["entities"],
};

export const DRIFT_DESIGNS: DesignRecords = PAGE_DESIGNS;
