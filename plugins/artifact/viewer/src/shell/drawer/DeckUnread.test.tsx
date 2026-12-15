import { cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import type { DesignRecords } from "@/data/bundle";
import type { RecordIndex } from "@/data/types";

import { DESIGNS, INDEX, installAdrs } from "../testSupport/App/fixtures";
import { drawerScope } from "../testSupport/App/queries";
import { renderAt } from "../testSupport/App/render";
import { installJsdomStubs } from "../testSupport/jsdom";
import { ALL_UNREAD_DESIGNS, ALL_UNREAD_INDEX, DRAWER_UNREAD_DESIGNS, DRAWER_UNREAD_INDEX, UNREAD_NAMES } from "../testSupport/unread/fixtures";
import { causeLines, comesBefore, unreadCard } from "../testSupport/unread/queries";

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
  expect(causeLines(dialog), "one line names the cause").toHaveLength(1);
  const card = unreadCard(UNREAD_NAMES, dialog);
  expect(card, "one card holds both names beside the cause").not.toBeNull();
  expect(card?.textContent ?? "", "the card names the count").toMatch(/\b2\b/);
  expect(card?.textContent ?? "", "the card names the cause").toMatch(/tracker could not be read/i);
}

async function sitsAboveTheLanes() {
  install(DRAWER_UNREAD_INDEX, DRAWER_UNREAD_DESIGNS);
  const dialog = await openDrawer();
  const card = unreadCard(UNREAD_NAMES, dialog) as HTMLElement;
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
  expect(causeLines(dialog), "no cause line").toHaveLength(0);
  expect(dialog.textContent ?? "").not.toMatch(/unread/i);
  expect(laneSections(dialog).flatMap(rowsOf), "the lane rows stay").toHaveLength(2);
}

async function keepsTheCardWhenNoDesignHoldsAStage() {
  install(ALL_UNREAD_INDEX, ALL_UNREAD_DESIGNS);
  const dialog = await openDrawer();
  const card = unreadCard(UNREAD_NAMES, dialog);
  expect(card, "the card shows every design, so none drops out of view").not.toBeNull();
}

async function searchKeepsLaneRowsAndTheCard() {
  install(DRAWER_UNREAD_INDEX, DRAWER_UNREAD_DESIGNS);
  const dialog = await openDrawer();
  const field = within(dialog).getByRole("textbox", { name: "Search the work items" });
  fireEvent.change(field, { target: { value: "cobuilder" } });
  await waitFor(() => expect(laneSections(dialog).flatMap(rowsOf)).toHaveLength(1));
  expect(unreadCard(UNREAD_NAMES, dialog), "a search narrows the lanes and leaves no design out of view").not.toBeNull();
}

describe("the Work drawer with unread designs", () => {
  it("shows one card that names the count, both designs, and the cause", showsOneCardWithBothNames);
  it("draws the card above every lane", sitsAboveTheLanes);
  it("keeps unread designs out of the lanes, so the lane rows count the staged designs only", keepsUnreadDesignsOutOfTheLanes);
  it("keeps the card when no design holds a stage", keepsTheCardWhenNoDesignHoldsAStage);
  it("keeps the card while a search narrows the lanes", searchKeepsLaneRowsAndTheCard);
});

describe("the Work drawer with no unread design", () => {
  it("shows no card", showsNoCardForANormalIndex);
});
