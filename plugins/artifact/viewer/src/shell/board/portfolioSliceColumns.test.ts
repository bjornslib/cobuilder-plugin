import { describe, expect, it } from "vitest";

import { boardRowsOf } from "@/data/board";
import { loadModule } from "@/data/testSupport/portfolio/load";
import { SCOPED_HASH } from "../testSupport/portfolio/board";
import { EXPECTED_GROUPS, EXPECTED_SLICE_IDS, SLICED_INDEX, SLICED_PORTFOLIO, SLICES, SLICES_HASH, SLICE_LABELS } from "../testSupport/portfolio/slices";
import { readBoardAddress } from "./address";
import { boardModelOf } from "./model";

interface Group { key: string; member?: string; slices: { id: string; title: string }[] }
interface Card { kind: string; group: Group }
interface Column { key: string; label: string; kind: string; count: number; hidden: boolean; emptyReason: string | null; cards: Card[] }
type SliceColumnsOf = (entity: unknown, address: unknown) => Column[];
type SliceColumnOf = (state: string, marks: readonly string[]) => string;

async function columnsOf(hash: string): Promise<Column[]> {
  const module = await loadModule<{ portfolioSliceColumns?: SliceColumnsOf }>("shell/board/portfolioBoard");
  expect(typeof module.portfolioSliceColumns, "portfolioBoard.ts exports portfolioSliceColumns").toBe("function");
  return (module.portfolioSliceColumns as SliceColumnsOf)(SLICED_PORTFOLIO, readBoardAddress(hash));
}

async function columnOfFn(): Promise<SliceColumnOf> {
  const module = await loadModule<{ portfolioSliceColumnOf?: SliceColumnOf }>("shell/board/status");
  expect(typeof module.portfolioSliceColumnOf, "status.ts exports portfolioSliceColumnOf").toBe("function");
  return module.portfolioSliceColumnOf as SliceColumnOf;
}

const idsOf = (column: Column) => column.cards.flatMap((card) => card.group.slices.map((one) => one.id));

const BY_STATE: Record<string, string> = {
  planned: "planned",
  "in progress": "in_progress",
  validated: "in_progress",
  integrated: "in_progress",
  merged: "done",
  unknown: "unknown",
  cut: "cut",
};

async function mapsEachSliceStateToAColumn() {
  const columnOf = await columnOfFn();
  for (const [state, column] of Object.entries(BY_STATE)) expect(columnOf(state, []), `the column of ${state}`).toBe(column);
}

async function sitsAnEscalatedSliceInProgress() {
  const columnOf = await columnOfFn();
  for (const state of ["merged", "planned", "unknown", "in progress"]) {
    expect(columnOf(state, ["escalated"]), `an escalated ${state} slice`).toBe("in_progress");
  }
  expect(columnOf("merged", ["integrated"]), "another mark moves nothing").toBe("done");
}

describe("the column of a slice", () => {
  it("maps each of the seven slice states to one of the five columns", mapsEachSliceStateToAColumn);
  it("sits a slice with the mark escalated in In progress", sitsAnEscalatedSliceInProgress);
});

async function buildsFiveColumnsOfSliceGroups() {
  const columns = await columnsOf(SLICES_HASH);
  expect(columns.map((column) => column.key)).toEqual(["planned", "in_progress", "done", "unknown", "cut"]);
  expect(columns.map((column) => column.label)).toEqual(SLICE_LABELS);
  expect(columns.every((column) => column.kind === "status")).toBe(true);
  expect(columns.flatMap((column) => column.cards).every((card) => card.kind === "slice-group")).toBe(true);
}

async function placesEachSliceInOneGroup() {
  const columns = await columnsOf(SLICES_HASH);
  expect(Object.fromEntries(columns.map((column) => [column.label, idsOf(column)]))).toEqual(EXPECTED_SLICE_IDS);
  expect(columns.flatMap(idsOf), "every counted slice once").toHaveLength(SLICES.length);
  expect(columns.map((column) => column.count)).toEqual(columns.map((column) => idsOf(column).length));
}

async function givesEachGroupItsMemberAndUniqueKey() {
  const columns = await columnsOf(SLICES_HASH);
  for (const column of columns) {
    const groups = column.cards.map((card) => card.group);
    expect(groups.map((group) => group.member), `the members of ${column.label}`).toEqual(EXPECTED_GROUPS[column.label].map((group) => group.member));
    expect(new Set(groups.map((group) => group.key)).size, `the keys of ${column.label} differ`).toBe(groups.length);
  }
}

async function ordersTheSlicesOfAGroupByNumber() {
  const columns = await columnsOf(SLICES_HASH);
  const group = columns[1].cards[1].group;
  expect(group.slices.map((one) => one.id)).toEqual(["beta/4", "beta/5"]);
}

async function keepsFiveColumnsAndMarksTheHiddenOne() {
  const columns = await columnsOf(`${SLICES_HASH}&hide=cut`);
  expect(columns).toHaveLength(5);
  expect(columns.filter((column) => column.hidden).map((column) => column.key)).toEqual(["cut"]);
  expect(columns.find((column) => column.key === "cut")?.count, "a hidden column keeps its count").toBe(1);
}

async function narrowsBySearchAndGivesTheEmptyReason() {
  const columns = await columnsOf(`${SLICES_HASH}&q=Zebra`);
  expect(columns.map(idsOf)).toEqual([["beta/6"], [], [], [], []]);
  expect(columns[1].emptyReason).toBe("No slice matches “Zebra”.");
}

describe("the columns of the slices grain", () => {
  it("builds five columns of slice groups", buildsFiveColumnsOfSliceGroups);
  it("places each counted slice in one group of its column", placesEachSliceInOneGroup);
  it("gives each group its member and a key that is unique in the column", givesEachGroupItsMemberAndUniqueKey);
  it("orders the slices of a group by number", ordersTheSlicesOfAGroupByNumber);
  it("keeps five columns and marks the hidden one", keepsFiveColumnsAndMarksTheHiddenOne);
  it("narrows by search and says which slices match no more", narrowsBySearchAndGivesTheEmptyReason);
});

const modelAt = (hash: string) => boardModelOf(boardRowsOf(SLICED_INDEX), readBoardAddress(hash) as never);

function buildsTheModelOfTheSlicesGrain() {
  const model = modelAt(SLICES_HASH);
  expect(model.level).toBe("portfolio");
  expect(model.cards).toBe("slices");
  expect(model.addressNotice).toBeNull();
  expect((model.counts as Record<string, unknown>).slices, "BoardCounts holds the slices pair").toEqual({ shown: SLICES.length, total: SLICES.length });
  expect([model.shown, model.total], "the shown count follows the grain").toEqual([SLICES.length, SLICES.length]);
}

function countsTheSearchOnTheSlicesGrain() {
  const model = modelAt(`${SLICES_HASH}&q=Zebra`);
  expect((model.counts as Record<string, unknown>).slices).toEqual({ shown: 1, total: SLICES.length });
}

function keepsTheEpicGrainByDefault() {
  const model = modelAt(SCOPED_HASH);
  expect(model.cards).toBe("epics");
  expect(model.columns.flatMap((column) => column.cards).every((card) => (card.kind as string) === "portfolio-epic")).toBe(true);
  expect([model.shown, model.total]).toEqual([8, 8]);
}

describe("the model of the slices grain", () => {
  it("builds the slices pair and the shown count from the entity", buildsTheModelOfTheSlicesGrain);
  it("counts the shown slices after a search", countsTheSearchOnTheSlicesGrain);
  it("keeps the epic cards on the epics grain", keepsTheEpicGrainByDefault);
});
