import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { resolvedJoinsOf } from "@/data/joins";
import { installJsdomStubs } from "../testSupport/jsdom";
import { boardColumn, openBoardAt, shownPair } from "../testSupport/board/queries";
import { EXPECTED_COLUMNS, FIVE_COLUMN_INDEX, FIVE_COLUMN_PORTFOLIO, LABELS, NO_UNKNOWN_NO_CUT_INDEX, SCOPED_HASH, SLICE_TITLE } from "../testSupport/portfolio/board";
import { EPIC_IDS, cardOf, cardText, cardsIn, columnOfEpic, use } from "../testSupport/portfolio/boardQueries";

beforeAll(installJsdomStubs);
beforeEach(() => use(FIVE_COLUMN_INDEX));
afterEach(cleanup);

async function showsFiveColumnsInOrder() {
  await openBoardAt(SCOPED_HASH);
  expect(screen.getAllByRole("heading", { level: 3 }).map((one) => one.textContent)).toEqual(LABELS);
  expect(window.location.hash).toBe(SCOPED_HASH);
  expect(screen.queryByRole("heading", { level: 1, name: "Kanban board" })).not.toBeNull();
}

async function placesEachEpicInItsColumn() {
  await openBoardAt(SCOPED_HASH);
  for (const [label, ids] of Object.entries(EXPECTED_COLUMNS)) {
    for (const id of ids) expect(cardOf(label, id), `${id} sits in ${label}`).toBeDefined();
    expect(cardsIn(label).length, `${label} holds ${ids.length} cards`).toBe(ids.length);
  }
}

async function countsEachColumnInItsName() {
  await openBoardAt(SCOPED_HASH);
  for (const [label, ids] of Object.entries(EXPECTED_COLUMNS)) {
    expect(screen.queryByRole("region", { name: `${label} ${ids.length}` }), `the name of ${label}`).not.toBeNull();
  }
}

async function showsAMemberTagOnEachCard() {
  await openBoardAt(SCOPED_HASH);
  for (const id of EPIC_IDS) {
    expect(cardOf(columnOfEpic(id), id), `the card of ${id}`).toBeDefined();
    expect(cardText(id), `the member tag of ${id}`).toContain(id.split("/")[0]);
  }
}

async function showsTheStateWordOnEachCard() {
  await openBoardAt(SCOPED_HASH);
  for (const epic of FIVE_COLUMN_PORTFOLIO.epics) expect(cardText(epic.id), `the word of ${epic.id}`).toContain(epic.state);
}

async function readsTheStateOfJoinsEpicStatus() {
  await openBoardAt(SCOPED_HASH);
  const joins = resolvedJoinsOf(FIVE_COLUMN_INDEX);
  const designEpics = FIVE_COLUMN_INDEX.entities.epic.filter((one) => EPIC_IDS.includes(one.id));
  expect(designEpics.length, "the index holds the design epics").toBe(6);
  for (const epic of designEpics) expect(cardText(epic.id), `the card of ${epic.id}`).toContain(joins.epicState(epic).state);
}

async function linksADesignEpicToItsEpicPage() {
  await openBoardAt(SCOPED_HASH);
  const links = within(cardOf("In progress", "beta/E2") as HTMLElement).queryAllByRole("link");
  expect(links.map((one) => one.getAttribute("href"))).toContain("#/beta/build/epics/E2");
}

async function linksNoEpicOfAPlanFolder() {
  await openBoardAt(SCOPED_HASH);
  const card = cardOf("In progress", "plan-only/E9") as HTMLElement;
  expect(card, "the card of plan-only/E9").toBeDefined();
  const hrefs = within(card).queryAllByRole("link").map((one) => one.getAttribute("href") ?? "");
  expect(hrefs.filter((href) => href.includes("/epics/"))).toEqual([]);
}

async function showsTheEpicCountPairAndNoProgramCard() {
  await openBoardAt(SCOPED_HASH);
  expect(shownPair(/^epics$/i)).toBe("8 of 8");
  expect(screen.queryByRole("region", { name: /^Ready to build\b/ }), "no program board").toBeNull();
}

describe("the scoped board", () => {
  it("shows five columns in order", showsFiveColumnsInOrder);
  it("places each epic in the column of its word", placesEachEpicInItsColumn);
  it("counts the cards of each column in its name", countsEachColumnInItsName);
  it("shows a member tag on each card", showsAMemberTagOnEachCard);
  it("shows the state word on each card", showsTheStateWordOnEachCard);
  it("reads the state of joins.epic_status on the card", readsTheStateOfJoinsEpicStatus);
  it("links the card of a design epic to its epic page", linksADesignEpicToItsEpicPage);
  it("links no card of a plan folder epic", linksNoEpicOfAPlanFolder);
  it("shows the epic count pair and no program card", showsTheEpicCountPairAndNoProgramCard);
});

async function showsFiveColumnsWithUnknownAndCutEmpty() {
  use(NO_UNKNOWN_NO_CUT_INDEX);
  await openBoardAt(SCOPED_HASH);
  for (const label of LABELS) expect(boardColumn(label), `the column ${label} shows`).not.toBeNull();
  expect(cardsIn("Unknown")).toHaveLength(0);
  expect(cardsIn("Cut")).toHaveLength(0);
  expect(screen.queryByRole("region", { name: "Unknown 0" })).not.toBeNull();
  expect(screen.queryByRole("region", { name: "Cut 0" })).not.toBeNull();
  expect(cardsIn("Done").length, "the other columns hold their cards").toBe(2);
}

async function givesAnEmptyColumnAReason() {
  use(NO_UNKNOWN_NO_CUT_INDEX);
  await openBoardAt(SCOPED_HASH);
  expect(boardColumn("Unknown")?.textContent ?? "", "an empty Unknown column says why").toContain("No epic is unknown.");
  expect(boardColumn("Cut")?.textContent ?? "", "an empty Cut column says why").toContain("No epic is cut.");
}

async function narrowsBySearchOnTheMember() {
  await openBoardAt(`${SCOPED_HASH}&q=plan-only`);
  const held = LABELS.flatMap((label) => cardsIn(label)).map((card) => card.textContent ?? "");
  expect(held.length, "two epics of plan-only match").toBe(2);
  expect(held.every((text) => text.includes("plan-only"))).toBe(true);
}

async function narrowsBySearchOnTheSliceTitle() {
  await openBoardAt(`${SCOPED_HASH}&q=${encodeURIComponent(SLICE_TITLE)}`);
  expect(LABELS.flatMap((label) => cardsIn(label)).length, "the slice title matches its epic").toBe(1);
  expect(cardOf("Planned", "beta/E3"), "beta/E3 holds the slice").toBeDefined();
}

describe("the scoped board with an empty column or a search", () => {
  it("shows the five columns when Unknown and Cut are empty", showsFiveColumnsWithUnknownAndCutEmpty);
  it("gives an empty column a reason", givesAnEmptyColumnAReason);
  it("narrows by search on the member", narrowsBySearchOnTheMember);
  it("narrows by search on the slice title", narrowsBySearchOnTheSliceTitle);
});
