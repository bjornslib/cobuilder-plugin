import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { installJsdomStubs } from "../testSupport/jsdom";
import { openBoardAt, shownPair } from "../testSupport/board/queries";
import { cardOf, cardsIn, use } from "../testSupport/portfolio/boardQueries";
import { sliceItemsIn } from "../testSupport/portfolio/sliceQueries";
import {
  BETA_EPIC_COLUMNS,
  BETA_SLICE_COLUMNS,
  CHIPS_INDEX,
  EXPECTED_EPIC_COLUMNS,
  SCOPED_HASH,
  SLICES_HASH,
} from "../testSupport/portfolio/chips";

beforeAll(installJsdomStubs);
beforeEach(() => use(CHIPS_INDEX));
afterEach(cleanup);

const BETA_HASH = `${SCOPED_HASH}&member=beta`;
const BETA_SLICES_HASH = `${SLICES_HASH}&member=beta`;
const GHOST_HASH = `${SCOPED_HASH}&member=ghost`;
const LABELS = Object.keys(EXPECTED_EPIC_COLUMNS);

async function showsTheCardsOfOneMember() {
  await openBoardAt(BETA_HASH);
  for (const label of LABELS) {
    const ids = BETA_EPIC_COLUMNS[label];
    for (const id of ids) expect(cardOf(label, id), `${id} sits in ${label}`).toBeDefined();
    expect(cardsIn(label), `${label} holds ${ids.length} cards`).toHaveLength(ids.length);
  }
}

async function countsTheColumnsOfTheMember() {
  await openBoardAt(BETA_HASH);
  for (const label of LABELS) {
    expect(screen.queryByRole("region", { name: `${label} ${BETA_EPIC_COLUMNS[label].length}` }), `the name of ${label}`).not.toBeNull();
  }
}

async function followsTheShownEpicCount() {
  await openBoardAt(BETA_HASH);
  expect(shownPair(/^epics$/i)).toMatch(/^3 of /);
}

async function followsTheTotalEpicCount() {
  await openBoardAt(BETA_HASH);
  expect(shownPair(/^epics$/i), "the member is a scope, so the total follows").toBe("3 of 3");
}

describe("the member filter on the epics grain", () => {
  it("shows the cards of one member", showsTheCardsOfOneMember);
  it("counts the cards of the member in each column name", countsTheColumnsOfTheMember);
  it("narrows the shown count of epics", followsTheShownEpicCount);
  it("narrows the total count of epics", followsTheTotalEpicCount);
});

async function showsTheSlicesOfOneMember() {
  await openBoardAt(BETA_SLICES_HASH);
  for (const label of LABELS) {
    const items = sliceItemsIn(label);
    expect(items, `${label} holds ${BETA_SLICE_COLUMNS[label]} slices`).toHaveLength(BETA_SLICE_COLUMNS[label]);
    expect(items.every((item) => !/gamma|delta|plan-only/.test(item.textContent ?? "")), `${label} holds no slice of another member`).toBe(true);
  }
}

async function followsTheSliceCounts() {
  await openBoardAt(BETA_SLICES_HASH);
  expect(shownPair(/^slices$/i)).toBe("4 of 4");
}

describe("the member filter on the slices grain", () => {
  it("shows the slices of one member", showsTheSlicesOfOneMember);
  it("narrows the count of slices", followsTheSliceCounts);
});

async function narrowsWithTheSearch() {
  await openBoardAt(`${BETA_HASH}&q=the`);
  const held = LABELS.flatMap((label) => cardsIn(label));
  expect(held, "two epics of beta hold a slice title with the").toHaveLength(2);
  expect(cardOf("Done", "beta/E1")).toBeDefined();
  expect(cardOf("In progress", "beta/E2")).toBeDefined();
}

function noticeText(): string {
  return screen.queryAllByRole("status").map((one) => one.textContent ?? "").join(" ");
}

async function namesTheUnknownMemberInANotice() {
  await openBoardAt(GHOST_HASH);
  await waitFor(() => expect(noticeText()).toContain("ghost"));
  for (const label of LABELS) expect(cardsIn(label), `${label} holds its full set`).toHaveLength(EXPECTED_EPIC_COLUMNS[label].length);
}

async function clearsTheNoticeOnClose() {
  await openBoardAt(GHOST_HASH);
  await waitFor(() => expect(noticeText()).toContain("ghost"));
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(window.location.hash).not.toContain("member=ghost"));
  await waitFor(() => expect(noticeText()).not.toContain("ghost"));
}

describe("the member filter edge cases", () => {
  it("narrows by the search inside the member", narrowsWithTheSearch);
  it("names the unknown member in a notice and shows the full board", namesTheUnknownMemberInANotice);
  it("clears the notice on Close", clearsTheNoticeOnClose);
});
