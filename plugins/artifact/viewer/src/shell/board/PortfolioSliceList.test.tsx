import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { installJsdomStubs } from "../testSupport/jsdom";
import { boardColumn, found, openBoardAt, shownPair } from "../testSupport/board/queries";
import { SCOPED_HASH } from "../testSupport/portfolio/board";
import { cardOf, use } from "../testSupport/portfolio/boardQueries";
import { sliceItemsIn } from "../testSupport/portfolio/sliceQueries";
import {
  NO_UNKNOWN_NO_CUT_SLICED_INDEX,
  SLICED_INDEX,
  SLICED_PORTFOLIO,
  SLICES,
  SLICES_HASH,
  SLICE_LABELS,
} from "../testSupport/portfolio/slices";

beforeAll(installJsdomStubs);
beforeEach(() => use(SLICED_INDEX));
afterEach(cleanup);

function totalOf(): number {
  return Object.values(SLICED_PORTFOLIO.totals.slices as Record<string, number>).reduce((sum, count) => sum + count, 0);
}

async function showsTheSliceCountPairOfTheTotals() {
  await openBoardAt(SLICES_HASH);
  expect(totalOf(), "the totals of the entity").toBe(SLICES.length);
  expect(shownPair(/^slices$/i)).toBe(`${totalOf()} of ${totalOf()}`);
}

async function narrowsTheShownCountBySearch() {
  await openBoardAt(`${SLICES_HASH}&q=Zebra`);
  expect(shownPair(/^slices$/i)).toBe(`1 of ${totalOf()}`);
  expect(sliceItemsIn("Planned").map((item) => item.textContent ?? "").join("")).toContain("Zebra handoff");
  for (const label of ["In progress", "Done", "Unknown", "Cut"]) expect(sliceItemsIn(label), `${label} holds no match`).toHaveLength(0);
}

async function searchesOnTheMember() {
  await openBoardAt(`${SLICES_HASH}&q=plan-only`);
  const held = SLICE_LABELS.flatMap((label) => sliceItemsIn(label)).map((item) => item.textContent ?? "");
  expect(held.length, "two slices of plan-only").toBe(2);
  expect(shownPair(/^slices$/i)).toBe(`2 of ${totalOf()}`);
}

async function givesAnEmptyColumnTheSliceReason() {
  await openBoardAt(`${SLICES_HASH}&q=Zebra`);
  expect(boardColumn("Done")?.textContent ?? "").toContain("No slice matches “Zebra”.");
}

describe("the counts and the search of the slices grain", () => {
  it("shows a slice pair that equals the totals of the entity", showsTheSliceCountPairOfTheTotals);
  it("narrows the shown count by search on a slice title", narrowsTheShownCountBySearch);
  it("matches the search on the member", searchesOnTheMember);
  it("says that no slice matches when a column loses its slices to the search", givesAnEmptyColumnTheSliceReason);
});

async function keepsFiveColumnsWhenUnknownAndCutHoldNoSlice() {
  use(NO_UNKNOWN_NO_CUT_SLICED_INDEX);
  await openBoardAt(SLICES_HASH);
  for (const label of SLICE_LABELS) expect(boardColumn(label), `the column ${label} shows`).not.toBeNull();
  expect(screen.queryByRole("region", { name: "Unknown 0" })).not.toBeNull();
  expect(screen.queryByRole("region", { name: "Cut 0" })).not.toBeNull();
  expect(boardColumn("Unknown")?.textContent ?? "").toContain("No slice is unknown.");
  expect(boardColumn("Cut")?.textContent ?? "").toContain("No slice is cut.");
}

async function namesTheSliceOnTheRailOfAHiddenColumn() {
  await openBoardAt(`${SLICES_HASH}&hide=cut`);
  expect(await found(() => screen.queryByRole("button", { name: "Show Cut, 1 slice" }), "the rail of Cut")).not.toBeNull();
  expect(boardColumn("Cut")).toBeNull();
}

describe("the columns of the slices grain", () => {
  it("keeps five columns, with a reason, when Unknown and Cut hold no slice", keepsFiveColumnsWhenUnknownAndCutHoldNoSlice);
  it("names a slice, and not an epic, on the rail of a hidden column", namesTheSliceOnTheRailOfAHiddenColumn);
});

function toggleOf(id: string): { card: HTMLElement; toggle: HTMLElement | null } {
  const card = cardOf("In progress", id) as HTMLElement;
  expect(card, `the card of ${id}`).toBeDefined();
  return { card, toggle: within(card).queryByRole("button", { name: /^Show the \d+ slices? of / }) };
}

function pressable(id: string): HTMLElement {
  const { toggle } = toggleOf(id);
  expect(toggle, `the toggle of ${id}`).not.toBeNull();
  return toggle as HTMLElement;
}

async function collapsesTheSliceListOfAnEpicCard() {
  await openBoardAt(SCOPED_HASH);
  const { toggle } = toggleOf("beta/E2");
  expect(toggle, "the toggle of beta/E2").not.toBeNull();
  expect(toggle?.getAttribute("aria-expanded")).toBe("false");
  expect(toggle?.getAttribute("aria-label")).toMatch(/^Show the 2 slices of /);
  expect(toggle?.closest("a"), "the toggle sits outside a link").toBeNull();
  expect(screen.queryByText("Wire the rail"), "the slice list starts collapsed").toBeNull();
}

async function expandsTheSliceListOfAnEpicCard() {
  await openBoardAt(SCOPED_HASH);
  const toggle = pressable("beta/E2");
  fireEvent.click(toggle);
  await waitFor(() => expect(toggle.getAttribute("aria-expanded")).toBe("true"));
  expect(toggle.getAttribute("aria-label")).toMatch(/^Hide the 2 slices of /);
  const list = document.getElementById(toggle.getAttribute("aria-controls") ?? "");
  expect(list?.textContent ?? "", "aria-controls names the slice list").toMatch(/Wire the rail[\s\S]*Close the loop/);
  expect(window.location.hash, "the toggle writes no address").toBe(SCOPED_HASH);
}

async function collapsesTheSliceListAgain() {
  await openBoardAt(SCOPED_HASH);
  const toggle = pressable("beta/E2");
  fireEvent.click(toggle);
  await waitFor(() => expect(toggle.getAttribute("aria-expanded")).toBe("true"));
  fireEvent.click(toggle);
  await waitFor(() => expect(toggle.getAttribute("aria-expanded")).toBe("false"));
  expect(screen.queryByText("Wire the rail")).toBeNull();
}

async function opensOneEpicAtATimeInItsOwnCard() {
  await openBoardAt(SCOPED_HASH);
  fireEvent.click(pressable("beta/E2"));
  await waitFor(() => expect(screen.queryByText("Wire the rail")).not.toBeNull());
  expect(screen.queryByText("Review the pipe"), "the card of gamma/E1 stays collapsed").toBeNull();
}

async function showsNoToggleOnAnEpicWithNoSlice() {
  await openBoardAt(SCOPED_HASH);
  const card = cardOf("Done", "delta/E1") as HTMLElement;
  expect(card, "the card of delta/E1").toBeDefined();
  expect(within(card).queryByRole("button", { name: /slices? of / }), "an epic with no slice has no toggle").toBeNull();
}

describe("the slice list of an epic card", () => {
  it("starts collapsed, with a toggle outside the head link", collapsesTheSliceListOfAnEpicCard);
  it("expands in place from the toggle and writes no address", expandsTheSliceListOfAnEpicCard);
  it("collapses again from the same toggle", collapsesTheSliceListAgain);
  it("expands the list of the pressed card only", opensOneEpicAtATimeInItsOwnCard);
  it("shows no toggle on an epic with no slice", showsNoToggleOnAnEpicWithNoSlice);
});
