import type { DesignRecords } from "@/data/bundle";
import type { DesignEntity, DesignRow, RecordIndex } from "@/data/types";

import { DESIGNS, INDEX } from "../App/fixtures";
import { ROW_BASE } from "../designRow";
import { BOARD_DESIGNS, BOARD_INDEX } from "../board/fixtures";

export const NO_STAGE = null as unknown as string;

export const UNREAD_NAMES = ["unread-alpha", "unread-beta"] as const;

export const unreadDesign = (id: string): DesignEntity => ({
  id,
  name: id,
  outcome: `The outcome of ${id}.`,
  stage: NO_STAGE,
});

export const unreadRow = (id: string): DesignRow => ({
  design: unreadDesign(id),
  ...ROW_BASE,
  pullRequests: [],
});

const unreadTracker = { stage_source: "unread" as unknown as "goal", next_ready: null, pull_requests: [] };

const unreadRecords = (names: readonly string[]): DesignRecords =>
  Object.fromEntries(names.map((id) => [id, { goal: { name: id, outcome: `The outcome of ${id}.` } }])) as unknown as DesignRecords;

function withUnread(base: RecordIndex, names: readonly string[]): RecordIndex {
  return {
    ...base,
    entities: { ...base.entities, design: [...base.entities.design, ...names.map(unreadDesign)] },
    joins: {
      ...base.joins,
      tracker: { adapter: "beads", read: false },
      design_tracker: { ...base.joins.design_tracker, ...Object.fromEntries(names.map((id) => [id, unreadTracker])) },
    },
  };
}

export const DRAWER_UNREAD_INDEX: RecordIndex = withUnread(INDEX, UNREAD_NAMES);
export const DRAWER_UNREAD_DESIGNS: DesignRecords = { ...DESIGNS, ...unreadRecords(UNREAD_NAMES) };

export const ALL_UNREAD_INDEX: RecordIndex = {
  ...withUnread(INDEX, UNREAD_NAMES),
  entities: { ...INDEX.entities, design: UNREAD_NAMES.map(unreadDesign), epic: [], pull_request: [], publication: [] },
  joins: { ...INDEX.joins, epic_to_pull_request: {}, tracker: { adapter: "beads", read: false } },
};
export const ALL_UNREAD_DESIGNS: DesignRecords = unreadRecords(UNREAD_NAMES);

const STAGED = ["alpha", "beta", "gamma", "delta"];
const isStaged = (id: string) => STAGED.includes(id);
const staged: RecordIndex = {
  ...BOARD_INDEX,
  entities: {
    ...BOARD_INDEX.entities,
    design: BOARD_INDEX.entities.design.filter((one) => isStaged(one.id)),
    epic: BOARD_INDEX.entities.epic.filter((one) => isStaged(one.design)),
    slice: BOARD_INDEX.entities.slice.filter((one) => one.feature !== "lost-plan"),
  },
  joins: {
    ...BOARD_INDEX.joins,
    slice_to_epic_unresolved: { "alpha/1": "no epic in the plan" },
    epic_status: Object.fromEntries(Object.entries(BOARD_INDEX.joins.epic_status).filter(([id]) => !id.startsWith("old-"))),
  },
};

export const STAGED_BOARD_INDEX: RecordIndex = staged;
export const BOARD_UNREAD_INDEX: RecordIndex = withUnread(staged, UNREAD_NAMES);
export const BOARD_UNREAD_DESIGNS: DesignRecords = { ...BOARD_DESIGNS, ...unreadRecords(UNREAD_NAMES) };
