import { describe, expect, it } from "vitest";

import { boardRowsOf } from "@/data/board";
import type { RecordIndex } from "@/data/types";
import { loadModule } from "@/data/testSupport/portfolio/load";
import {
  EXPECTED_COLUMNS,
  FIVE_COLUMN_INDEX,
  FIVE_COLUMN_PORTFOLIO,
  INVALID_NAME,
  INVALID_REASON,
  LABELS,
  SCOPED_DESIGN_IDS,
  SCOPED_HASH,
} from "../testSupport/portfolio/board";
import { readBoardAddress } from "./address";
import { boardModelOf } from "./model";

interface Card { kind: string; card: { member: string; statusWord: string; href: string | null; epic: { id: string } } }
interface Column { key: string; label: string; kind: string; shape: string | null; count: number; hidden: boolean; cards: Card[] }
type ColumnsOf = (entity: unknown, address: unknown, designIds: ReadonlySet<string>) => Column[];

async function columnsOf(hash: string): Promise<Column[]> {
  const module = await loadModule<{ portfolioColumns?: ColumnsOf }>("shell/board/portfolioBoard");
  expect(typeof module.portfolioColumns, "portfolioBoard.ts exports portfolioColumns").toBe("function");
  return (module.portfolioColumns as ColumnsOf)(FIVE_COLUMN_PORTFOLIO, readBoardAddress(hash), SCOPED_DESIGN_IDS);
}

const idsOf = (column: Column) => column.cards.map((card) => card.card.epic.id);
const modelAt = (hash: string) => boardModelOf(boardRowsOf(FIVE_COLUMN_INDEX), readBoardAddress(hash) as never);

async function buildsFiveColumnsInOrder() {
  const columns = await columnsOf(SCOPED_HASH);
  expect(columns.map((column) => column.key)).toEqual(["planned", "in_progress", "done", "unknown", "cut"]);
  expect(columns.map((column) => column.label)).toEqual(LABELS);
  expect(columns.every((column) => column.kind === "status")).toBe(true);
  expect(columns.map((column) => column.shape)).toEqual(["circle", "half", "filled", null, null]);
  expect(columns.some((column) => column.hidden), "no column is hidden by default").toBe(false);
}

async function sortsCardsInPortfolioThenEpicOrder() {
  const columns = await columnsOf(SCOPED_HASH);
  expect(Object.fromEntries(columns.map((column) => [column.label, idsOf(column)]))).toEqual(EXPECTED_COLUMNS);
  expect(columns.map((column) => column.count)).toEqual(columns.map((column) => column.cards.length));
}

async function givesEachCardItsMemberWordAndHref() {
  const cards = (await columnsOf(SCOPED_HASH)).flatMap((column) => column.cards);
  expect(cards.every((one) => one.kind === "portfolio-epic")).toBe(true);
  for (const { card } of cards) expect(card.member, `the member of ${card.epic.id}`).toBe(card.epic.id.split("/")[0]);
  const byId = Object.fromEntries(cards.map(({ card }) => [card.epic.id, card]));
  expect(byId["delta/E1"].statusWord).toBe("merged by pull request");
  expect(byId["beta/E1"]).toMatchObject({ statusWord: "merged", href: "#/beta/build/epics/E1" });
  expect(byId["plan-only/E9"].href, "a plan folder has no epic page").toBeNull();
}

async function keepsAllFiveColumnsWhenTwoAreHidden() {
  const columns = await columnsOf(`${SCOPED_HASH}&hide=unknown,cut`);
  expect(columns).toHaveLength(5);
  expect(columns.filter((column) => column.hidden).map((column) => column.key)).toEqual(["unknown", "cut"]);
  expect(columns.find((column) => column.key === "cut")?.count, "a hidden column keeps its count").toBe(1);
}

describe("the columns of the scoped board", () => {
  it("builds five columns in order, with a shape for the first three", buildsFiveColumnsInOrder);
  it("sorts the cards in portfolio order, then epic order", sortsCardsInPortfolioThenEpicOrder);
  it("gives each card its member, its word, and its href", givesEachCardItsMemberWordAndHref);
  it("keeps all five columns and marks the hidden ones", keepsAllFiveColumnsWhenTwoAreHidden);
});

function readsTheRowsOfThePortfolios() {
  const rows = boardRowsOf(FIVE_COLUMN_INDEX) as unknown as { portfolios?: unknown };
  expect(rows.portfolios, "BoardRows.portfolios holds the entity rows").toEqual(FIVE_COLUMN_INDEX.entities.portfolio);
}

function readsAnOldIndexAsNoPortfolio() {
  const entities = { ...FIVE_COLUMN_INDEX.entities, portfolio: undefined };
  const old = { ...FIVE_COLUMN_INDEX, entities } as unknown as RecordIndex;
  expect((boardRowsOf(old) as unknown as { portfolios?: unknown }).portfolios).toEqual([]);
}

function buildsTheScopedModelWithTheEpicsPair() {
  const model = modelAt(SCOPED_HASH);
  expect(model.level).toBe("portfolio");
  expect(model.columns.map((column) => column.label)).toEqual(LABELS);
  expect(model.addressNotice).toBeNull();
  expect((model.counts as Record<string, unknown>).epics, "BoardCounts holds the epics pair").toEqual({ shown: 8, total: 8 });
}

function givesAnUnknownPortfolioTheProgramBoard() {
  const model = modelAt("#/board?portfolio=no-such-portfolio");
  expect(model.level, "the program board").toBe("programs");
  expect(model.addressNotice).toEqual({ kind: "unknown-portfolio", value: "no-such-portfolio" });
}

function givesAnInvalidPortfolioItsReason() {
  const model = modelAt(`#/board?portfolio=${INVALID_NAME}`);
  expect(model.addressNotice).toEqual({ kind: "invalid-portfolio", reason: INVALID_REASON });
  expect(model.columns.filter((column) => column.cards.length > 0), "no card shows").toEqual([]);
}

function keepsTheProgramModelOfAnOlderAddress() {
  const model = modelAt("#/board");
  expect(model.level).toBe("programs");
  expect(model.addressNotice).toBeNull();
}

describe("the model of the scoped board", () => {
  it("reads the portfolio rows into BoardRows", readsTheRowsOfThePortfolios);
  it("reads an old index as no portfolio", readsAnOldIndexAsNoPortfolio);
  it("builds the scoped model with the epics count pair", buildsTheScopedModelWithTheEpicsPair);
  it("gives an unknown portfolio the program board and the notice unknown-portfolio", givesAnUnknownPortfolioTheProgramBoard);
  it("gives an invalid portfolio the notice invalid-portfolio with its reason", givesAnInvalidPortfolioItsReason);
  it("keeps the program model of an older address", keepsTheProgramModelOfAnOlderAddress);
});
