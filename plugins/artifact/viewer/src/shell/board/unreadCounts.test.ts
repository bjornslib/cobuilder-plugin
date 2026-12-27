import { describe, expect, it } from "vitest";

import type { SliceEntity } from "@/data/types";
import type { BoardEpic, BoardRows } from "@/data/types/board";

import { BOARD_ROWS, PROGRAM_BOARD } from "../testSupport/board/fixtures";
import { unreadDesign } from "../testSupport/unread/fixtures";
import { boardModelOf } from "./model";

const SHOW_ALL = { ...PROGRAM_BOARD, hide: [] };
const UNREAD_IDS = ["unread-alpha", "unread-beta"];

const epicOf = (id: string): BoardEpic => {
  const [design, epicId] = id.split("/");
  return { id, epicId, design, title: `Epic ${id}`, branch: null, pr: null, status: "planned", lifecycle: "open" };
};

const sliceOf = (id: string): SliceEntity => {
  const [feature, n] = id.split("/");
  return { id, feature, n: Number(n), title: `Slice ${id}`, ends_with: "", score: null, attempts: 0, state: "planned" };
};

/** The staged board plus two unread designs. Each holds an epic, a slice that joins it, and a slice that joins no epic. */
const WITH_UNREAD: BoardRows = {
  ...BOARD_ROWS,
  programs: [...BOARD_ROWS.programs, ...UNREAD_IDS.map(unreadDesign)],
  epics: [...BOARD_ROWS.epics, ...UNREAD_IDS.map((id) => epicOf(`${id}/E1`))],
  slices: [...BOARD_ROWS.slices, ...UNREAD_IDS.flatMap((id) => [sliceOf(`${id}/1`), sliceOf(`${id}/2`)])],
  epicOfSlice: new Map([...BOARD_ROWS.epicOfSlice, ...UNREAD_IDS.map((id) => [`${id}/1`, `${id}/E1`] as [string, string])]),
  nextReady: new Map([...BOARD_ROWS.nextReady, ...UNREAD_IDS.map((id) => [id, null] as [string, null])]),
};

/** Only unread designs, with their epics and slices. */
const ALL_UNREAD: BoardRows = {
  ...WITH_UNREAD,
  programs: WITH_UNREAD.programs.filter((design) => design.stage === null),
  epics: WITH_UNREAD.epics.filter((epic) => UNREAD_IDS.includes(epic.design)),
  slices: WITH_UNREAD.slices.filter((slice) => UNREAD_IDS.includes(slice.feature)),
  orphanSlices: [],
};

const namesOf = (rows: BoardRows, q: string) => boardModelOf(rows, { ...SHOW_ALL, q }).unread.map((design) => design.name);

const staged = () => boardModelOf(BOARD_ROWS, SHOW_ALL).counts;
const withUnread = () => boardModelOf(WITH_UNREAD, SHOW_ALL).counts;

function keepsTheEpicTotal() {
  expect(withUnread().epics).toEqual(staged().epics);
}

function keepsTheSliceTotal() {
  expect(withUnread().slices).toEqual(staged().slices);
}

function keepsTheProgramTotal() {
  expect(withUnread().programs).toEqual(staged().programs);
}

function countsNothingWhenEveryDesignIsUnread() {
  const { counts } = boardModelOf(ALL_UNREAD, SHOW_ALL);
  expect([counts.programs, counts.epics, counts.slices]).toEqual(Array(3).fill({ shown: 0, total: 0 }));
}

function listsEveryUnreadDesignForNoFindText() {
  expect(namesOf(WITH_UNREAD, "")).toEqual(UNREAD_IDS);
}

function listsTheDesignsWhoseNameHoldsTheFindText() {
  expect(namesOf(WITH_UNREAD, "unread-alpha")).toEqual(["unread-alpha"]);
}

function ignoresTheCaseOfTheFindText() {
  expect(namesOf(WITH_UNREAD, "UNREAD-BETA")).toEqual(["unread-beta"]);
}

function listsNothingWhenNoNameMatches() {
  expect(namesOf(WITH_UNREAD, "gamma")).toEqual([]);
}

describe("the totals of the program board leave out the unread designs", () => {
  it("keeps the epic total of the staged designs when unread designs hold epics", keepsTheEpicTotal);
  it("keeps the slice total of the staged designs when unread designs hold slices", keepsTheSliceTotal);
  it("keeps the program total of the staged designs", keepsTheProgramTotal);
  it("counts no epic and no slice when every design is unread", countsNothingWhenEveryDesignIsUnread);
});

describe("the unread list of the program board follows the find text", () => {
  it("lists every unread design when the find text is empty", listsEveryUnreadDesignForNoFindText);
  it("lists only the unread designs whose name holds the find text", listsTheDesignsWhoseNameHoldsTheFindText);
  it("ignores the case of the find text", ignoresTheCaseOfTheFindText);
  it("lists no unread design when the find text matches none of them", listsNothingWhenNoNameMatches);
});
