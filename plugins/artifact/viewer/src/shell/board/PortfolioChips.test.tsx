import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { installJsdomStubs } from "../testSupport/jsdom";
import { openBoardAt } from "../testSupport/board/queries";
import { use, columnRegions } from "../testSupport/portfolio/boardQueries";
import { chipHolding, chipsIn, epicCard, markTextsIn, sliceItem } from "../testSupport/portfolio/chipQueries";
import {
  CHIPS_INDEX,
  MARKS,
  NO_TRACKER_INDEX,
  OK_LINE,
  REPAIR_STEP,
  SCOPED_HASH,
  SLICES_HASH,
  TABLE_DRIFT,
  UNREADABLE_INDEX,
  UNREADABLE_LINE,
} from "../testSupport/portfolio/chips";

beforeAll(installJsdomStubs);
beforeEach(() => use(CHIPS_INDEX));
afterEach(cleanup);

const EPIC_OF_MARK: Record<string, string> = {
  "table drift": "beta/E2",
  "tracker unreadable": "beta/E3",
  "closed early": "gamma/E1",
  "partial merge": "beta/E2",
  "integrated": "plan-only/E9",
  "escalated": "delta/E1",
};

const SLICE_OF_MARK: Record<string, [column: string, title: string]> = {
  "table drift": ["In progress", "Wire the rail"],
  "tracker unreadable": ["Unknown", "Zebra handoff"],
  "closed early": ["In progress", "Review the pipe"],
  "partial merge": ["In progress", "Wire the rail"],
  "integrated": ["In progress", "Close the loop"],
  "escalated": ["In progress", "Rescue the gate"],
};

async function showsOneChipForTheMarkOnAnEpicCard(mark: string) {
  await openBoardAt(SCOPED_HASH);
  expect(chipsIn(epicCard(EPIC_OF_MARK[mark]), mark), `one chip of ${mark}`).toHaveLength(1);
}

async function showsOnlyTheMarksOfTheEpic() {
  await openBoardAt(SCOPED_HASH);
  expect(markTextsIn(epicCard("beta/E3"), MARKS)).toEqual(["tracker unreadable"]);
  expect(markTextsIn(epicCard("beta/E2"), MARKS)).toEqual(["table drift", "partial merge"]);
  expect(markTextsIn(epicCard("beta/E1"), MARKS), "an epic with no mark shows no chip").toEqual([]);
}

async function holdsTheRepairCommandInTheDriftChipOfAnEpic() {
  await openBoardAt(SCOPED_HASH);
  const chip = chipHolding(epicCard("beta/E2"), "table drift", TABLE_DRIFT.repair);
  expect(chip, "the drift chip holds the repair command in a code span").not.toBeNull();
  expect(chip?.textContent ?? "", "the drift chip is not the partial merge chip").not.toContain("partial merge");
}

async function holdsNoCommandInAnotherChip() {
  await openBoardAt(SCOPED_HASH);
  const [chip] = chipsIn(epicCard("beta/E2"), "partial merge");
  expect(chip, "the partial merge chip").toBeDefined();
  expect(chip.querySelector("code"), "a chip of another mark holds no command").toBeNull();
}

describe("the mark chips of an epic card", () => {
  it.each(MARKS)("shows one chip for the mark %s", showsOneChipForTheMarkOnAnEpicCard);
  it("shows the marks of the epic and no other", showsOnlyTheMarksOfTheEpic);
  it("holds the repair command in the drift chip", holdsTheRepairCommandInTheDriftChipOfAnEpic);
  it("holds no command in a chip of another mark", holdsNoCommandInAnotherChip);
});

async function showsOneChipForTheMarkOnASliceRow(mark: string) {
  await openBoardAt(SLICES_HASH);
  const [column, title] = SLICE_OF_MARK[mark];
  expect(chipsIn(sliceItem(column, title), mark), `one chip of ${mark}`).toHaveLength(1);
}

async function showsOnlyTheMarksOfTheSlice() {
  await openBoardAt(SLICES_HASH);
  expect(markTextsIn(sliceItem("In progress", "Wire the rail"), MARKS)).toEqual(["table drift", "partial merge"]);
  expect(markTextsIn(sliceItem("Done", "Cut the base"), MARKS), "a slice with no mark shows no chip").toEqual([]);
}

async function holdsTheRepairCommandInTheDriftChipOfASlice() {
  await openBoardAt(SLICES_HASH);
  const chip = chipHolding(sliceItem("In progress", "Wire the rail"), "table drift", TABLE_DRIFT.repair);
  expect(chip, "the drift chip holds the repair command in a code span").not.toBeNull();
  expect(chip?.textContent ?? "").not.toContain("partial merge");
}

describe("the mark chips of a slice row", () => {
  it.each(MARKS)("shows one chip for the mark %s", showsOneChipForTheMarkOnASliceRow);
  it("shows the marks of the slice and no other", showsOnlyTheMarksOfTheSlice);
  it("holds the repair command in the drift chip", holdsTheRepairCommandInTheDriftChipOfASlice);
});

function holderOf(text: string | RegExp): HTMLElement | undefined {
  const holds = (node: Element) => (typeof text === "string" ? (node.textContent ?? "").includes(text) : text.test(node.textContent ?? ""));
  const nodes = Array.from(document.body.querySelectorAll<HTMLElement>("*"));
  return nodes.find((node) => holds(node) && !Array.from(node.children).some(holds));
}

function outsideTheColumns(node: HTMLElement | undefined): boolean {
  return node !== undefined && !columnRegions().some((region) => region.contains(node));
}

async function showsTheEvidenceLineInTheHeader() {
  await openBoardAt(SCOPED_HASH);
  const line = holderOf(OK_LINE);
  expect(line, "the evidence line").toBeDefined();
  expect(outsideTheColumns(line), "the line sits in the header, not in a column").toBe(true);
}

async function showsTheEvidenceLineOnTheSliceGrain() {
  await openBoardAt(SLICES_HASH);
  expect(outsideTheColumns(holderOf(OK_LINE)), "the evidence line sits in the header").toBe(true);
}

async function showsTheCountOfWarnings() {
  await openBoardAt(SCOPED_HASH);
  const count = holderOf(/\b2 warnings\b/);
  expect(count, "the count of two warnings").toBeDefined();
  expect(outsideTheColumns(count), "the count sits in the header").toBe(true);
}

async function showsTheCountOfOneWarningInTheSingular() {
  use(UNREADABLE_INDEX);
  await openBoardAt(SCOPED_HASH);
  expect(outsideTheColumns(holderOf(/\b1 warning(?!s)/)), "the count of one warning").toBe(true);
}

async function showsNoRepairStepsWhenTheTrackerReadsOk() {
  await openBoardAt(SCOPED_HASH);
  await waitFor(() => expect(holderOf(OK_LINE), "the evidence line").toBeDefined());
  expect(screen.queryAllByRole("listitem").filter((item) => (item.textContent ?? "").includes(REPAIR_STEP))).toHaveLength(0);
}

async function showsTheUnreadableLineAndTheRepairSteps() {
  use(UNREADABLE_INDEX);
  await openBoardAt(SCOPED_HASH);
  expect(outsideTheColumns(holderOf(UNREADABLE_LINE)), "the unreadable line").toBe(true);
  const steps = screen.queryAllByRole("listitem").filter((item) => (item.textContent ?? "").includes(REPAIR_STEP));
  expect(steps.length, "a repair step names tracker.py doctor").toBeGreaterThan(0);
  expect(steps.every((step) => outsideTheColumns(step)), "the steps sit in the header").toBe(true);
}

async function showsTheRepairStepsWhenNoTrackerExists() {
  use(NO_TRACKER_INDEX);
  await openBoardAt(SCOPED_HASH);
  expect(holderOf("Evidence: tracker none."), "the line for a repo with no tracker").toBeDefined();
  expect(screen.queryAllByRole("listitem").some((item) => (item.textContent ?? "").includes(REPAIR_STEP)), "a repair step").toBe(true);
}

describe("the evidence header of the scoped board", () => {
  it("shows the evidence line", showsTheEvidenceLineInTheHeader);
  it("shows the evidence line on the slice grain", showsTheEvidenceLineOnTheSliceGrain);
  it("shows the count of warnings", showsTheCountOfWarnings);
  it("writes one warning in the singular", showsTheCountOfOneWarningInTheSingular);
  it("shows no repair step when the tracker reads ok", showsNoRepairStepsWhenTheTrackerReadsOk);
  it("shows the unreadable line and the repair steps", showsTheUnreadableLineAndTheRepairSteps);
  it("shows the repair steps when no tracker exists", showsTheRepairStepsWhenNoTrackerExists);
});
