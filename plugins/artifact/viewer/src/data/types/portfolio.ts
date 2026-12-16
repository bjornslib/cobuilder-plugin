export type SliceState = "cut" | "merged" | "integrated" | "validated" | "in progress" | "planned" | "unknown";
export type EpicWord = SliceState | "merged by pull request";
export type PortfolioMark = "table drift" | "tracker unreadable" | "closed early" | "partial merge" | "integrated" | "escalated";

export interface PortfolioEvidence {
  tracker: "ok" | "unreadable" | "none";
  reason: string | null;
  merged_pull_requests: string | null;
}

export interface PortfolioMember {
  program: string;
  stage: string | null;
  stage_source: string;
  left: { date: string; reason: string } | null;
  counts_as: string | null;
  slices: Record<SliceState, number>;
}

export interface PortfolioSlice {
  id: string;
  epic: string;
  member: string;
  n: number;
  title: string;
  state: SliceState;
  marks: PortfolioMark[];
  evidence: string;
}

export interface PortfolioEpic {
  id: string;
  member: string;
  state: EpicWord;
  board_state: string;
  marks: PortfolioMark[];
  evidence: string;
  slices: Record<SliceState, number>;
}

export interface PortfolioDrift {
  id: string;
  table_says: string;
  derived: string;
  repair: string;
}

export interface PortfolioTotals {
  slices: Record<SliceState, number>;
  epics: Record<SliceState, number>;
}

export interface PortfolioScore {
  mean: number | null;
  lowest: number | null;
  lowest_slice: string | null;
  unscored: number;
  escalated: number;
}

export interface PortfolioHours {
  human: number | null;
  ai: number | null;
  known: number;
  closed: number;
}

/** One portfolio of the index. An invalid file keeps its identity and holds `reason`, with no totals. */
export interface PortfolioEntity {
  id: string;
  name: string;
  title: string;
  outcome: string;
  status: "ok" | "invalid";
  reason?: string;
  evidence: PortfolioEvidence;
  members: PortfolioMember[];
  slices: PortfolioSlice[];
  epics: PortfolioEpic[];
  totals: PortfolioTotals | null;
  score: PortfolioScore | null;
  hours: PortfolioHours | null;
  drift: PortfolioDrift[];
  /** The index writes the `gh` row of each pull request that matches no slice. */
  unmatched_pull_requests: Array<{ number: number; headRefName: string; mergedAt: string }>;
  warnings: string[];
}
