import type { DesignEntity, SliceEntity } from "@/data/types";
import type { BoardEpic } from "@/data/types/board";
import type { PortfolioEpic, PortfolioMark, PortfolioSlice } from "@/data/types/portfolio";

import type { BoardAddress, BoardLevel, CardGrain } from "./address";
import type { ProgramRows } from "./programBoard";
import type { StatusShape } from "./status";

export interface BoardCount {
  shown: number;
  total: number;
}
export interface BoardCounts {
  programs?: BoardCount;
  epics?: BoardCount;
  slices?: BoardCount;
}

export interface ProgramCardModel {
  program: ProgramRows;
  counts: { planned: number; inProgress: number; done: number };
  slices: { total: number; done: number; nextReadyN: number | null };
  prompt: string | null;
}

export interface NoProgramModel {
  count: number;
  plans: number;
  href: string;
}

export interface EpicCardModel {
  epic: BoardEpic;
  /** The epic's slices, ordered by slice number. */
  slices: SliceEntity[];
  statusWord: string;
  slicesDone: boolean;
  prompt: string | null;
}

export interface SliceGroupModel {
  /** A stable head id: the epic id, or `no-epic`. */
  key: string;
  /** The head text: the epic label, or "No epic". */
  label: string;
  /** The bare epic id of the group's page. Null for "No epic". */
  epicId: string | null;
  slices: SliceEntity[];
}

export interface PortfolioEpicCardModel {
  epic: PortfolioEpic;
  /** The member program that holds the epic. */
  member: string;
  /** The counted slices of the epic, in entity order. */
  slices: PortfolioSlice[];
  statusWord: string;
  marks: PortfolioMark[];
  /** The repair command of each slice of the epic that has table drift, by slice id. */
  repairs: Record<string, string>;
  /** The epic page of the member, or null when the member has no design. */
  href: string | null;
}

export interface PortfolioSliceGroupModel {
  /** A stable head id in the column: the member and the epic id. */
  key: string;
  /** The member program that holds the epic. */
  member: string;
  /** The bare epic id. */
  epicId: string;
  /** The epic page of the member, or null when the member has no design. */
  href: string | null;
  /** The slices of the group in this column, ordered by slice number. */
  slices: PortfolioSlice[];
  /** The repair command of each slice of the group that has table drift, by slice id. */
  repairs: Record<string, string>;
}

/**
 * The card of the scoped board. A column holds it in `BoardColumn.cards`, typed as a
 * `BoardCard`, because the board draws one card kind in each level. `portfolioBoard.ts`
 * holds the one cast and the one reader.
 */
export type PortfolioBoardCard =
  | { kind: "portfolio-epic"; card: PortfolioEpicCardModel }
  | { kind: "slice-group"; group: PortfolioSliceGroupModel };

export type BoardCard =
  | { kind: "program"; card: ProgramCardModel }
  | { kind: "epic"; card: EpicCardModel }
  | { kind: "slice-group"; group: SliceGroupModel };

export interface BoardColumn {
  key: string;
  label: string;
  kind: "stage" | "status";
  shape: StatusShape | null;
  count: number;
  hidden: boolean;
  /** `null` on a hidden column, and on a column that holds a card. */
  emptyReason: string | null;
  cards: BoardCard[];
}

export type AddressNotice =
  | { kind: "unknown-program"; value: string }
  | { kind: "unknown-portfolio"; value: string }
  | { kind: "unknown-member"; value: string }
  | { kind: "invalid-portfolio"; reason: string };
export type CopyNotice = { kind: "copied" } | { kind: "failed"; prompt: string };

/** The evidence of a scoped board: the header line, the repair steps, and the count of warnings. */
export interface BoardEvidence {
  line: string;
  steps: string[];
  warnings: number;
  /** The name of the portfolio, for the link to its page. */
  portfolio: string;
}

export interface BoardModel {
  /** The address the model drew. */
  address: BoardAddress;
  level: BoardLevel;
  /** The `h2` on the lower boards: the program name. Null on the program board. */
  subject: string | null;
  cards: CardGrain;
  columns: BoardColumn[];
  counts: BoardCounts;
  /** The records the visible columns show. */
  shown: number;
  /** The records the board holds before the search, hidden columns included. */
  total: number;
  /** The line under the columns on the epics grain, when slices join no epic. */
  unjoinedNote: string | null;
  noProgram: NoProgramModel | null;
  /** The designs with no stage. They sit on one card, and in no column. Empty below the program board. */
  unread: DesignEntity[];
  /** The evidence header of the scoped board. Null on the other boards, and on an invalid portfolio. */
  evidence: BoardEvidence | null;
  /** The notice that the address earned, or null. */
  addressNotice: AddressNotice | null;
  /** The index build time with its label in the reader's time zone. Null when the index holds none. */
  builtAt: BoardBuildTime | null;
}

export interface BoardBuildTime {
  iso: string;
  label: string;
}
