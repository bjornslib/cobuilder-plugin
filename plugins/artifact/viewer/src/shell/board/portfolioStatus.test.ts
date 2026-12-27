import { describe, expect, it } from "vitest";

import * as status from "./status";

type Key = "planned" | "in_progress" | "done" | "unknown" | "cut";
interface Column { key: string; label: string; shape: string | null }
interface StatusApi {
  PORTFOLIO_COLUMNS?: readonly Column[];
  portfolioColumnOf?: (word: string | null | undefined) => Key;
}
const api = status as unknown as StatusApi;

const EPIC_WORDS: Record<string, Key> = {
  "planned": "planned",
  "in progress": "in_progress",
  "validated": "in_progress",
  "integrated": "in_progress",
  "merged": "done",
  "merged by pull request": "done",
  "unknown": "unknown",
  "cut": "cut",
};

function columnOf(word: string | null | undefined): Key {
  expect(typeof api.portfolioColumnOf, "status.ts exports portfolioColumnOf").toBe("function");
  return (api.portfolioColumnOf as NonNullable<StatusApi["portfolioColumnOf"]>)(word);
}

function listsTheFiveColumnsInOrder() {
  expect(Array.isArray(api.PORTFOLIO_COLUMNS), "status.ts exports PORTFOLIO_COLUMNS").toBe(true);
  const columns = api.PORTFOLIO_COLUMNS as readonly Column[];
  expect(columns.map((column) => column.key)).toEqual(["planned", "in_progress", "done", "unknown", "cut"]);
  expect(columns.map((column) => column.label)).toEqual(["Planned", "In progress", "Done", "Unknown", "Cut"]);
}

function givesNoShapeToUnknownAndCut() {
  const columns = (api.PORTFOLIO_COLUMNS ?? []) as readonly Column[];
  expect(columns, "the five columns exist").toHaveLength(5);
  expect(columns.slice(0, 3).map((column) => column.shape)).toEqual(["circle", "half", "filled"]);
  expect(columns.slice(3).map((column) => column.shape)).toEqual([null, null]);
}

function keepsTheThreeProgramBoardColumns() {
  expect(status.STATUS_COLUMNS.map((column) => column.key), "the program board keeps three columns").toEqual(["planned", "in_progress", "done"]);
}

function mapsEachEpicWordToItsColumn() {
  for (const [word, column] of Object.entries(EPIC_WORDS)) {
    expect(columnOf(word), `${word} goes to ${column}`).toBe(column);
  }
}

function sendsAWordTheMapLacksToInProgress() {
  expect(columnOf("drafting")).toBe("in_progress");
  for (const missing of [null, undefined, ""]) {
    expect(columnOf(missing), `${String(missing)} reads In progress`).toBe("in_progress");
  }
}

function keepsTheProgramBoardMapAsItWas() {
  expect(status.epicColumnOf("merged by pull request")).toBe("done");
  expect(status.epicColumnOf("cut")).toBe("done");
  expect(status.epicColumnOf("unknown")).toBe("in_progress");
}

describe("the five columns of the scoped board", () => {
  it("lists Planned, In progress, Done, Unknown, and Cut in order", listsTheFiveColumnsInOrder);
  it("gives Unknown and Cut no shape", givesNoShapeToUnknownAndCut);
  it("keeps three columns on the program board", keepsTheThreeProgramBoardColumns);
  it("maps each of the eight epic words to its column", mapsEachEpicWordToItsColumn);
  it("sends a word that the map lacks, and a missing word, to In progress", sendsAWordTheMapLacksToInProgress);
  it("keeps the program board map as it was", keepsTheProgramBoardMapAsItWas);
});
