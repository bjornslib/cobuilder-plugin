import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { installJsdomStubs } from "../testSupport/jsdom";
import { found, openBoardAt } from "../testSupport/board/queries";
import { SCOPED_HASH } from "../testSupport/portfolio/board";
import { use } from "../testSupport/portfolio/boardQueries";
import { groupsIn, headTextOf, namesEpic, readGroups, sliceItemsIn } from "../testSupport/portfolio/sliceQueries";
import {
  EXPECTED_GROUPS,
  EXPECTED_SLICE_IDS,
  SLICED_INDEX,
  SLICES,
  SLICES_HASH,
  SLICE_LABELS,
} from "../testSupport/portfolio/slices";

beforeAll(installJsdomStubs);
beforeEach(() => use(SLICED_INDEX));
afterEach(cleanup);

function cardsButton(name: string): HTMLElement | null {
  const group = screen.queryByRole("group", { name: "Cards" });
  return group === null ? null : within(group).queryByRole("button", { name });
}

async function showsTheCardsSwitchOnTheScopedBoard() {
  await openBoardAt(SCOPED_HASH);
  const epics = await found(() => cardsButton("Epics"), "the Cards switch");
  expect(epics.getAttribute("aria-pressed")).toBe("true");
  expect(cardsButton("Slices")?.getAttribute("aria-pressed")).toBe("false");
}

async function writesCardsSlicesToTheAddress() {
  await openBoardAt(SCOPED_HASH);
  fireEvent.click(await found(() => cardsButton("Slices"), "the Slices button"));
  await waitFor(() => expect(window.location.hash).toBe(SLICES_HASH));
  await waitFor(() => expect(cardsButton("Slices")?.getAttribute("aria-pressed")).toBe("true"));
  expect(cardsButton("Epics")?.getAttribute("aria-pressed")).toBe("false");
}

async function returnsToEpicCards() {
  await openBoardAt(SLICES_HASH);
  fireEvent.click(await found(() => cardsButton("Epics"), "the Epics button"));
  await waitFor(() => expect(window.location.hash).toBe(SCOPED_HASH));
  await waitFor(() => expect(screen.queryByText("Zebra handoff"), "no slice title shows on the epics grain").toBeNull());
}

describe("the Cards switch of the scoped board", () => {
  it("shows the switch with Epics pressed", showsTheCardsSwitchOnTheScopedBoard);
  it("writes cards=slices when Slices is pressed", writesCardsSlicesToTheAddress);
  it("returns to epic cards with Epics", returnsToEpicCards);
});

async function showsEverySliceOnce() {
  await openBoardAt(SLICES_HASH);
  for (const one of SLICES) expect(screen.queryAllByText(one.title), `${one.title} shows once`).toHaveLength(1);
  const items = SLICE_LABELS.flatMap((label) => sliceItemsIn(label));
  expect(items, "one item for each counted slice").toHaveLength(SLICES.length);
}

async function placesEachSliceInItsColumn() {
  await openBoardAt(SLICES_HASH);
  for (const label of SLICE_LABELS) {
    const titles = sliceItemsIn(label).map((item) => item.textContent ?? "");
    const expected = EXPECTED_GROUPS[label].flatMap((group) => group.titles);
    expect(titles.length, `${label} holds ${expected.length} slices`).toBe(expected.length);
    for (const title of expected) expect(titles.some((text) => text.includes(title)), `${title} sits in ${label}`).toBe(true);
  }
}

async function countsTheSlicesOfEachColumnInItsName() {
  await openBoardAt(SLICES_HASH);
  for (const label of SLICE_LABELS) {
    const count = EXPECTED_SLICE_IDS[label].length;
    expect(screen.queryByRole("region", { name: `${label} ${count}` }), `the name of ${label}`).not.toBeNull();
  }
}

async function sitsAnEscalatedSliceInProgress() {
  await openBoardAt(SLICES_HASH);
  expect(SLICES.find((one) => one.title === "Rescue the gate")?.state, "the slice is merged and escalated").toBe("merged");
  expect(sliceItemsIn("In progress").map((item) => item.textContent ?? "").some((text) => text.includes("Rescue the gate"))).toBe(true);
  expect(sliceItemsIn("Done").map((item) => item.textContent ?? "").some((text) => text.includes("Rescue the gate"))).toBe(false);
}

describe("the slices of the scoped board", () => {
  it("shows every counted slice once", showsEverySliceOnce);
  it("places each slice in the column of its state", placesEachSliceInItsColumn);
  it("counts the slices of each column in its name", countsTheSlicesOfEachColumnInItsName);
  it("sits an escalated slice in In progress", sitsAnEscalatedSliceInProgress);
});

function expectGroups(label: string): void {
  const read = readGroups(label);
  const expected = EXPECTED_GROUPS[label];
  expect(read.length, `${label} holds ${expected.length} groups`).toBe(expected.length);
  expected.forEach((group, at) => {
    expect(namesEpic(read[at].head, group.epic), `the head of group ${at} in ${label} names ${group.epic}`).toBe(true);
    expect(read[at].titles.length, `the slices of ${group.member}/${group.epic} in ${label}`).toBe(group.titles.length);
    group.titles.forEach((title, row) => expect(read[at].titles[row]).toContain(title));
  });
}

async function groupsTheSlicesByEpic() {
  await openBoardAt(SLICES_HASH);
  for (const label of SLICE_LABELS) expectGroups(label);
}

async function putsTheMemberTagOnTheGroupHead() {
  await openBoardAt(SLICES_HASH);
  for (const label of SLICE_LABELS) {
    EXPECTED_GROUPS[label].forEach((group, at) => {
      const held = groupsIn(label);
      expect(held.length, `${label} holds ${EXPECTED_GROUPS[label].length} groups`).toBe(EXPECTED_GROUPS[label].length);
      const head = headTextOf(held[at]);
      expect(head, `the head of ${group.member}/${group.epic} in ${label}`).toContain(group.member);
    });
  }
}

async function keepsTheOrderOfTheEpics() {
  await openBoardAt(SLICES_HASH);
  const groups = groupsIn("In progress");
  expect(groups.length, "In progress holds four groups").toBe(4);
  const heads = groups.map((group) => headTextOf(group));
  expect(heads[0], "beta/E1 first").toContain("beta");
  expect(namesEpic(heads[0], "E1")).toBe(true);
  expect(heads[2], "gamma/E1 third").toContain("gamma");
  expect(heads[3], "plan-only/E9 last").toContain("plan-only");
}

async function showsTheGroupSliceCount() {
  await openBoardAt(SLICES_HASH);
  const groups = groupsIn("Done");
  expect(groups.length, "Done holds one group").toBe(1);
  expect(headTextOf(groups[0]), "the head of beta/E1 in Done shows 2").toContain("2");
}

describe("the groups of the slices grain", () => {
  it("groups the slices by epic, in epic order, in each column", groupsTheSlicesByEpic);
  it("puts the member tag on each group head", putsTheMemberTagOnTheGroupHead);
  it("keeps the portfolio order of the epics across members", keepsTheOrderOfTheEpics);
  it("shows the count of slices on the group head", showsTheGroupSliceCount);
});
