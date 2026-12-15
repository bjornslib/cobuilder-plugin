import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import type { DesignRecords } from "@/data/bundle";
import type { RecordIndex } from "@/data/types";

import { DESIGNS, INDEX, installAdrs } from "../testSupport/App/fixtures";
import { drawerScope } from "../testSupport/App/queries";
import { renderAt } from "../testSupport/App/render";
import { installJsdomStubs } from "../testSupport/jsdom";
import { ALL_UNREAD_DESIGNS, ALL_UNREAD_INDEX, DRAWER_UNREAD_DESIGNS, DRAWER_UNREAD_INDEX, UNREAD_NAMES } from "../testSupport/unread/fixtures";
import { comesBefore, namesIn, unreadCard, unreadCards } from "../testSupport/unread/queries";

beforeAll(installJsdomStubs);

afterEach(cleanup);

function install(index: RecordIndex, designs: DesignRecords) {
  window.INDEX = index;
  window.DESIGNS = designs;
  installAdrs();
}

async function openDrawer(): Promise<HTMLElement> {
  renderAt("#/");
  return waitFor(() => drawerScope());
}

function laneSections(dialog: HTMLElement): HTMLElement[] {
  return within(dialog).getAllByRole("region").filter((one) => one.querySelector("h3") !== null);
}

function rowsOf(section: HTMLElement): string[] {
  return Array.from(section.querySelectorAll("button[aria-pressed]")).map((one) => one.getAttribute("aria-label") ?? "");
}

async function showsOneCardWithBothNames() {
  install(DRAWER_UNREAD_INDEX, DRAWER_UNREAD_DESIGNS);
  const dialog = await openDrawer();
  expect(unreadCards(dialog), "one card").toHaveLength(1);
  const card = unreadCard(dialog) as HTMLElement;
  expect(namesIn(card), "one list item for each unread design").toEqual([...UNREAD_NAMES]);
}

async function sitsAboveTheLanes() {
  install(DRAWER_UNREAD_INDEX, DRAWER_UNREAD_DESIGNS);
  const dialog = await openDrawer();
  const card = unreadCard(dialog) as HTMLElement;
  expect(card, "the card").not.toBeNull();
  const lanes = laneSections(dialog);
  expect(lanes.length, "the drawer draws its lanes").toBeGreaterThan(0);
  for (const lane of lanes) {
    expect(lane.contains(card), `the card sits outside the ${lane.getAttribute("aria-label")} lane`).toBe(false);
    expect(comesBefore(card, lane), `the card comes before the ${lane.getAttribute("aria-label")} lane`).toBe(true);
  }
}

async function keepsUnreadDesignsOutOfTheLanes() {
  install(DRAWER_UNREAD_INDEX, DRAWER_UNREAD_DESIGNS);
  const dialog = await openDrawer();
  const rows = laneSections(dialog).flatMap(rowsOf);
  expect(rows.some((label) => label.includes("unread-")), "no unread design reads as a lane row").toBe(false);
  expect(rows, "the two staged designs keep their lane rows").toHaveLength(2);
  for (const lane of laneSections(dialog)) {
    for (const name of UNREAD_NAMES) expect(lane.textContent ?? "", `${name} is not in ${lane.getAttribute("aria-label")}`).not.toContain(name);
  }
}

async function showsNoCardForANormalIndex() {
  install(INDEX, DESIGNS);
  const dialog = await openDrawer();
  expect(unreadCards(dialog), "no card").toHaveLength(0);
  expect(laneSections(dialog).flatMap(rowsOf), "the lane rows stay").toHaveLength(2);
}

async function keepsTheCardWhenNoDesignHoldsAStage() {
  install(ALL_UNREAD_INDEX, ALL_UNREAD_DESIGNS);
  const dialog = await openDrawer();
  const card = unreadCard(dialog);
  expect(card, "the card shows every design, so none drops out of view").not.toBeNull();
}

async function searchKeepsLaneRowsAndTheCard() {
  install(DRAWER_UNREAD_INDEX, DRAWER_UNREAD_DESIGNS);
  const dialog = await openDrawer();
  const field = within(dialog).getByRole("textbox", { name: "Search the work items" });
  fireEvent.change(field, { target: { value: "cobuilder" } });
  await waitFor(() => expect(laneSections(dialog).flatMap(rowsOf)).toHaveLength(1));
  expect(unreadCard(dialog), "a search narrows the lanes and leaves no design out of view").not.toBeNull();
}

describe("the Work drawer with unread designs", () => {
  it("shows one labelled card that lists both designs", showsOneCardWithBothNames);
  it("draws the card above every lane", sitsAboveTheLanes);
  it("keeps unread designs out of the lanes, so the lane rows count the staged designs only", keepsUnreadDesignsOutOfTheLanes);
  it("keeps the card when no design holds a stage", keepsTheCardWhenNoDesignHoldsAStage);
  it("keeps the card while a search narrows the lanes", searchKeepsLaneRowsAndTheCard);
});

describe("the Work drawer with no unread design", () => {
  it("shows no card", showsNoCardForANormalIndex);
});
