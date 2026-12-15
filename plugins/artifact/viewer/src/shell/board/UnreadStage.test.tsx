import { cleanup, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { DesignRecords } from "@/data/bundle";
import type { RecordIndex } from "@/data/types";

import { installAdrs } from "../testSupport/App/fixtures";
import { BOARD_DESIGNS } from "../testSupport/board/fixtures";
import { boardColumn, columnText, found, openBoardAt, programsIn, visibleColumnLabels } from "../testSupport/board/queries";
import { installJsdomStubs } from "../testSupport/jsdom";
import { BOARD_UNREAD_DESIGNS, BOARD_UNREAD_INDEX, STAGED_BOARD_INDEX, UNREAD_NAMES } from "../testSupport/unread/fixtures";
import { causeLines, comesBefore, unreadCard } from "../testSupport/unread/queries";

const STAGE_LABELS = ["Needs a decision", "Ready to build", "In review", "Shipped"];
const STAGED_COUNT = 4;

beforeAll(installJsdomStubs);

afterEach(cleanup);

function install(index: RecordIndex, designs: DesignRecords) {
  window.INDEX = index;
  window.DESIGNS = designs;
  installAdrs();
}

beforeEach(() => install(BOARD_UNREAD_INDEX, BOARD_UNREAD_DESIGNS));

const card = () => unreadCard(UNREAD_NAMES);

async function showsOneCardWithBothNames() {
  await openBoardAt("#/board");
  expect(causeLines(), "one line names the cause").toHaveLength(1);
  const found_ = await found(card, "one card holds both names beside the cause");
  expect(found_.textContent ?? "", "the card names the count").toMatch(/\b2\b/);
  expect(found_.textContent ?? "", "the card names the cause").toMatch(/tracker could not be read/i);
}

async function sitsAboveTheColumns() {
  await openBoardAt("#/board");
  const shown = await found(card, "the card");
  const columns = visibleColumnLabels();
  expect(columns.length, "the board draws its columns").toBeGreaterThan(0);
  for (const label of STAGE_LABELS) {
    const column = boardColumn(label);
    expect(column, `the ${label} column`).not.toBeNull();
    expect(column?.contains(shown), `the card sits outside the ${label} column`).toBe(false);
    expect(comesBefore(shown, column as HTMLElement), `the card comes before the ${label} column`).toBe(true);
  }
}

async function keepsUnreadProgramsOutOfTheColumns() {
  await openBoardAt("#/board");
  for (const label of STAGE_LABELS) {
    for (const name of UNREAD_NAMES) expect(columnText(label), `${name} is not in ${label}`).not.toContain(name);
  }
}

async function dropsNoDesignOutOfView() {
  await openBoardAt("#/board");
  const programCards = STAGE_LABELS.flatMap(programsIn);
  expect(programCards, "every staged program keeps its card").toHaveLength(STAGED_COUNT);
  const designs = window.INDEX?.entities.design ?? [];
  expect(programCards.length + UNREAD_NAMES.length, "program cards plus unread designs equal the designs").toBe(designs.length);
  const shown = await found(card, "the card that lists the unread designs");
  for (const name of UNREAD_NAMES) expect(shown.textContent ?? "").toContain(name);
}

async function showsNoCardForAStagedBundle() {
  cleanup();
  install(STAGED_BOARD_INDEX, BOARD_DESIGNS);
  await openBoardAt("#/board");
  await found(() => screen.queryByRole("link", { name: "Open the epic board of beta" }), "the program board");
  expect(causeLines(), "no cause line").toHaveLength(0);
  expect(STAGE_LABELS.flatMap(programsIn), "the staged programs show").toHaveLength(STAGED_COUNT);
}

describe("the unread stage card on the program board", () => {
  it("shows one card that names the count, both designs, and the cause", showsOneCardWithBothNames);
  it("draws the card above every stage column", sitsAboveTheColumns);
  it("keeps unread designs out of the stage columns", keepsUnreadProgramsOutOfTheColumns);
  it("counts program cards plus unread designs as every design, so none drops out of view", dropsNoDesignOutOfView);
  it("shows no card when every design holds a stage", showsNoCardForAStagedBundle);
});
