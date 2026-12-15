import { describe, expect, it } from "vitest";

import { PROGRAM_BOARD } from "../testSupport/board/fixtures";
import { boardHash, columnKeysOf, defaultHide, hideToggled, readBoardAddress, type BoardAddress } from "./address";

type Loose = Record<string, unknown>;

const FIVE_KEYS = ["planned", "in_progress", "done", "unknown", "cut"];

const read = (hash: string): Loose | null => readBoardAddress(hash) as unknown as Loose | null;
const asAddress = (loose: Loose): BoardAddress => loose as unknown as BoardAddress;
const hashOf = (hash: string): string => boardHash(asAddress(read(hash) as Loose));

function readsThePortfolioLevel() {
  const address = read("#/board?portfolio=awams-pov");
  expect(address, "the address reads").not.toBeNull();
  expect(address?.level).toBe("portfolio");
  expect(address?.portfolio).toBe("awams-pov");
  expect(address?.member).toBeNull();
  expect(address?.program, "no epic board program").toBeNull();
  expect(address?.cards).toBe("epics");
  expect(address?.hide, "no column is hidden by default").toEqual([]);
}

function readsTheMemberKey() {
  const address = read("#/board?portfolio=awams-pov&member=beta");
  expect(address?.level).toBe("portfolio");
  expect(address?.portfolio).toBe("awams-pov");
  expect(address?.member).toBe("beta");
}

function readsTheOtherKeysOnThePortfolioBoard() {
  const address = read("#/board?portfolio=awams-pov&q=drawer&sort=progress&cards=slices&hide=unknown,cut");
  expect(address).toMatchObject({ level: "portfolio", portfolio: "awams-pov", q: "drawer", order: "progress", cards: "slices", hide: ["unknown", "cut"] });
}

function ignoresAMemberKeyWithNoPortfolio() {
  const address = read("#/board?member=beta");
  expect(address?.level, "the contrast: the address reads").toBe("programs");
  expect(address?.portfolio).toBeNull();
  expect(address?.member, "a member with no portfolio reads as no member").toBeNull();
}

function readsAnEmptyPortfolioValueAsNoPortfolio() {
  const address = read("#/board?portfolio=");
  expect(address?.level).toBe("programs");
  expect(address?.portfolio).toBeNull();
}

function letsProgramWinOverPortfolio() {
  const address = read("#/board?program=beta&portfolio=awams-pov");
  expect(address?.level).toBe("epics");
  expect(address?.program).toBe("beta");
  expect(address?.portfolio, "the portfolio is not read when the program wins").toBeNull();
}

function letsOrphansWinOverPortfolio() {
  const address = read("#/board?orphans=1&portfolio=awams-pov");
  expect(address?.level).toBe("orphans");
  expect(address?.portfolio).toBeNull();
}

function letsProgramWinOverBothOthers() {
  expect(read("#/board?program=beta&orphans=1&portfolio=awams-pov")?.level).toBe("epics");
}

function namesTheFiveColumnsOfThePortfolioLevel() {
  expect(columnKeysOf("portfolio" as never)).toEqual(FIVE_KEYS);
}

function showsNoColumnHiddenByDefault() {
  expect(defaultHide("portfolio" as never)).toEqual([]);
}

function readsHideInColumnOrder() {
  expect(read("#/board?portfolio=awams-pov&hide=cut,unknown")?.hide).toEqual(["unknown", "cut"]);
}

function keepsOneColumnVisible() {
  const all = read("#/board?portfolio=awams-pov&hide=planned,in_progress,done,unknown,cut");
  expect(all?.level).toBe("portfolio");
  expect(all?.hide).toEqual(["planned", "in_progress", "done", "unknown"]);
}

function writesTheKeysInOrder() {
  const hash = "#/board?portfolio=awams-pov&member=beta&q=x&sort=progress&cards=slices&hide=unknown";
  expect(hashOf(hash)).toBe(hash);
}

function writesTheBarePortfolioAddress() {
  expect(hashOf("#/board?portfolio=awams-pov")).toBe("#/board?portfolio=awams-pov");
}

function encodesThePortfolioValue() {
  expect(hashOf("#/board?portfolio=a%20b%26c")).toBe("#/board?portfolio=a%20b%26c");
  expect(read("#/board?portfolio=a%20b%26c")?.portfolio).toBe("a b&c");
}

function hidesAndShowsTheNewColumns() {
  const address = asAddress(read("#/board?portfolio=awams-pov") as Loose);
  const hidden = hideToggled(address, "cut");
  expect(hidden.hide, "Hide collapses the Cut column").toEqual(["cut"]);
  expect(hideToggled(hidden, "cut").hide, "Show restores it").toEqual([]);
  expect(boardHash(hidden)).toBe("#/board?portfolio=awams-pov&hide=cut");
}

function readsEachOlderAddressAsBefore() {
  expect(readBoardAddress("#/board")).toMatchObject({ ...PROGRAM_BOARD });
  expect(read("#/board?program=beta")).toMatchObject({ level: "epics", program: "beta", hide: [] });
  expect(read("#/board?orphans=1")).toMatchObject({ level: "orphans", hide: [] });
  expect(read("#/board")?.portfolio, "an older address holds no portfolio").toBeNull();
  expect(read("#/board")?.member, "an older address holds no member").toBeNull();
}

function roundTripsEachOlderAddress() {
  for (const hash of ["#/board", "#/board?q=x&sort=open&hide=shipped", "#/board?program=beta&cards=slices", "#/board?orphans=1&q=y"]) {
    expect(hashOf(hash), `the round trip of ${hash}`).toBe(hash);
  }
}

describe("the keys of the scoped board address", () => {
  it("reads the level portfolio with the portfolio name", readsThePortfolioLevel);
  it("reads the member key", readsTheMemberKey);
  it("reads the other keys on the portfolio board", readsTheOtherKeysOnThePortfolioBoard);
  it("reads a member key with no portfolio as no member", ignoresAMemberKeyWithNoPortfolio);
  it("reads an empty portfolio value as no portfolio", readsAnEmptyPortfolioValueAsNoPortfolio);
  it("lets program win over portfolio", letsProgramWinOverPortfolio);
  it("lets orphans win over portfolio", letsOrphansWinOverPortfolio);
  it("lets program win over orphans and portfolio together", letsProgramWinOverBothOthers);
});

describe("the columns and the writes of the scoped board address", () => {
  it("names the five columns of the portfolio level", namesTheFiveColumnsOfThePortfolioLevel);
  it("hides no column by default", showsNoColumnHiddenByDefault);
  it("reads hide in column order", readsHideInColumnOrder);
  it("keeps one column visible", keepsOneColumnVisible);
  it("writes the keys in the order portfolio, member, q, sort, cards, hide", writesTheKeysInOrder);
  it("writes the bare portfolio address with no other key", writesTheBarePortfolioAddress);
  it("encodes the portfolio value", encodesThePortfolioValue);
  it("hides and shows the Unknown and Cut columns", hidesAndShowsTheNewColumns);
});

describe("the older addresses", () => {
  it("reads each older address as before", readsEachOlderAddressAsBefore);
  it("writes each older address back unchanged", roundTripsEachOlderAddress);
});
