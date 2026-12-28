import type { DesignRecords } from "@/data/bundle";
import type { RecordIndex } from "@/data/types";
import { BOARD_DESIGNS, EPIC_BOARD_INDEX } from "@/shell/testSupport/board/fixtures";

import { OK_PORTFOLIO } from "./index";

const STATES = ["cut", "merged", "integrated", "validated", "in progress", "planned", "unknown"];
const counts = (part: Record<string, number>) => Object.fromEntries(STATES.map((state) => [state, part[state] ?? 0]));

export const PAGE_NAME = "awams-pov";
export const PAGE_TITLE = "AWAMS proof of value";
export const PAGE_OUTCOME = "The AWAMS proof of value runs from intake to the board, and a reader can check each step.";
export const PAGE_EVIDENCE_LINE = "Evidence: tracker ok. Merged pull requests: file dated 2026-12-10";
export const PAGE_HEADLINE = "3 of 7 slices merged, 1 validated, 1 in progress, and 2 planned";
export const LEFT_REASON = "The team moved to another build.";
export const NO_EPIC_TEXT = "No epic is counted for this member.";
export const EXAMPLE_HEADLINE = "20 of 45 slices merged, 8 integrated, 3 validated, 2 in progress, 12 planned, and 4 cut outside the total";
export const EXAMPLE_TOTALS = {
  slices: counts({ merged: 20, integrated: 8, validated: 3, "in progress": 2, planned: 12, cut: 4 }),
  epics: counts({}),
};
export const PAGE_DESIGN_IDS: ReadonlySet<string> = new Set(["alpha", "beta", "gamma", "delta"]);

interface MemberPart {
  program: string;
  stage: string | null;
  slices: Record<string, number>;
  left?: unknown;
}

const member = ({ program, stage, slices, left = null }: MemberPart) => ({
  program,
  stage,
  stage_source: "tracker",
  left,
  counts_as: null,
  slices: counts(slices),
});

interface EpicPart {
  id: string;
  state: string;
  marks: string[];
  evidence: string;
  slices: Record<string, number>;
}

const epic = (part: EpicPart) => ({ ...part, member: part.id.split("/")[0], board_state: part.state, slices: counts(part.slices) });

const SEEN = { id: PAGE_NAME, name: PAGE_NAME, title: PAGE_TITLE, outcome: PAGE_OUTCOME, status: "ok" };

export const PAGE_PORTFOLIO = {
  ...OK_PORTFOLIO,
  ...SEEN,
  evidence: { tracker: "ok", reason: null, merged_pull_requests: "2026-12-10" },
  members: [
    member({ program: "beta", stage: "build", slices: { merged: 3, "in progress": 1, planned: 2 } }),
    member({ program: "plan-only", stage: null, slices: { validated: 1 } }),
    member({ program: "quiet", stage: "build", slices: {} }),
    member({ program: "old-sn", stage: "shipped", slices: {}, left: { date: "2026-11-02", reason: LEFT_REASON } }),
  ],
  epics: [
    epic({ id: "beta/E1", state: "merged", marks: [], evidence: "tracker", slices: { merged: 3 } }),
    epic({ id: "beta/E2", state: "in progress", marks: ["partial merge", "table drift"], evidence: "integration branch", slices: { "in progress": 1 } }),
    epic({ id: "beta/E3", state: "planned", marks: [], evidence: "tracker", slices: { planned: 2 } }),
    epic({ id: "plan-only/E9", state: "validated", marks: ["integrated"], evidence: "integration branch", slices: { validated: 1 } }),
  ],
  totals: { slices: counts({ merged: 3, validated: 1, "in progress": 1, planned: 2 }), epics: counts({ merged: 1, validated: 1, "in progress": 1, planned: 1 }) },
};

const FOLD_WORDS = { "beta/E1": "merged", "beta/E2": "in progress", "beta/E3": "planned" };

export const PAGE_INDEX: RecordIndex = {
  ...EPIC_BOARD_INDEX,
  schema_version: "1.7",
  entities: { ...EPIC_BOARD_INDEX.entities, portfolio: [PAGE_PORTFOLIO] } as unknown as RecordIndex["entities"],
  joins: { ...EPIC_BOARD_INDEX.joins, epic_status: { ...EPIC_BOARD_INDEX.joins.epic_status, ...FOLD_WORDS } },
};

export const EPIC_OUTCOMES: Record<string, string> = {
  E1: "Epic one carries the first cut to the board.",
  E2: "Epic two wires the drawer to the board.",
  E3: "Epic three polishes the board.",
};

const beta = (BOARD_DESIGNS as Record<string, { goal: Record<string, unknown> }>).beta;
const goalEpic = ([id, outcome]: string[]) => ({ id, outcome, branch: `feat/beta-${id}`, pr: null, state: "planned" });
const betaGoal = { ...beta.goal, epics: Object.entries(EPIC_OUTCOMES).map(goalEpic) };

export const PAGE_DESIGNS = { ...BOARD_DESIGNS, beta: { ...beta, goal: betaGoal } } as unknown as DesignRecords;
