/**
 * Slice N17: the build trail of one slice at `#/<work>/build/slice/<n>`.
 *
 * The page holds five items, each marked with `data-trail-item`: the design record, the
 * gate approvals, the rubric, the validator score, and the hours. A rubric reads only
 * when the slice is completed, and the page does not trust the data alone. Slice 2 is
 * open, and its fixture rubric still holds a marker, so the cases prove the page hides
 * it. A missing hours figure reads "not recorded" and never 0.
 */

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import Shell from "./App";
import { sliceHref, sliceTrailHref } from "./model/routes";
import {
  CLOSED_MARKER,
  EPIC_TITLE,
  GATE_ROWS,
  HIDDEN,
  NOT_RECORDED,
  OPEN_MARKER,
  SLICE_ONE,
  SOURCE_CELL,
  WORK,
  installRecords,
} from "./testSupport/SliceTrail/fixtures";
import { installJsdomStubs } from "./testSupport/jsdom";

beforeAll(() => {
  installJsdomStubs();
  Element.prototype.scrollIntoView = () => undefined;
});

beforeEach(installRecords);

afterEach(cleanup);

const ZERO_FIGURE = /(?<![\d.])0(?![\d.])/;
const ITEMS = ["design", "gates", "rubric", "validator", "hours"];

function item(name: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(`[data-trail-item="${name}"]`);
  expect(found, `the page holds the ${name} item`).toBeTruthy();
  return found as HTMLElement;
}

async function openTrail(n: number | string): Promise<void> {
  window.location.hash = sliceTrailHref(WORK, n);
  render(<Shell />);
  await waitFor(() => expect(document.querySelector("[data-trail-item]")).not.toBeNull());
}

function textOf(name: string): string {
  return item(name).textContent ?? "";
}

async function holdsFiveItems() {
  await openTrail(1);
  const names = Array.from(document.querySelectorAll("[data-trail-item]")).map((el) => el.getAttribute("data-trail-item"));
  expect(names).toEqual(ITEMS);
}

async function designRecordEqualsSource() {
  await openTrail(1);
  const text = textOf("design");
  expect(text).toContain(SLICE_ONE.title);
  expect(text).toContain(WORK);
  expect(text).toContain("E1");
  expect(text).toContain(EPIC_TITLE);
  expect(text).toContain(SLICE_ONE.ends_with);
}

async function gatesEqualSource() {
  await openTrail(1);
  const text = textOf("gates");
  for (const gate of GATE_ROWS) {
    expect(text).toContain(gate.n);
    expect(text).toContain(gate.name);
    expect(text).toContain(gate.state.split(" ")[0]);
  }
}

async function closedSliceShowsWholeRubric() {
  await openTrail(1);
  const text = textOf("rubric");
  expect(text).toContain("Rubric title 1");
  expect(text).toContain(CLOSED_MARKER);
  expect(text).toContain("The work meets the criterion.");
  expect(text).not.toContain(HIDDEN);
}

async function validatorEqualsSource() {
  await openTrail(1);
  const text = textOf("validator");
  expect(text).toContain("0.90");
  expect(text).toMatch(/2\s+attempts/);
}

async function hoursKeepHumanAndAiApart() {
  await openTrail(1);
  const hours = item("hours");
  const text = textOf("hours");
  expect(text).toContain(SOURCE_CELL);
  for (const figure of ["0.4", "0.3", "1.0"]) expect(text).toContain(figure);
  expect(text).toContain("Human hours: 0.5");
  expect(text).toContain("AI hours: 1.7");
  expect(within(hours).queryAllByText(NOT_RECORDED)).toHaveLength(0);
}

async function openSliceHidesRubric() {
  await openTrail(2);
  expect(textOf("rubric")).toContain(HIDDEN);
  expect(document.body.innerHTML).not.toContain(OPEN_MARKER);
  expect(textOf("validator")).toContain("unrecorded");
}

async function missingHoursEntityReadsNotRecorded() {
  await openTrail(3);
  const text = textOf("hours");
  expect(text).toContain(`Human hours: ${NOT_RECORDED}`);
  expect(text).toContain(`AI hours: ${NOT_RECORDED}`);
  expect(text).not.toMatch(ZERO_FIGURE);
}

async function missingFigureReadsNotRecorded() {
  await openTrail(4);
  const text = textOf("hours");
  expect(text).toContain("Not yet given by Bjorn");
  expect(text).toContain(`Human hours: ${NOT_RECORDED}`);
  expect(text).toContain("AI hours: 0.6");
  expect(text).not.toMatch(ZERO_FIGURE);
}

async function unknownNShowsAbsenceLine() {
  window.location.hash = sliceTrailHref(WORK, 99);
  render(<Shell />);
  await waitFor(() => expect(screen.getByText(/No slice 99/)).toBeTruthy());
  expect(document.querySelector("[data-trail-item]")).toBeNull();
}

async function backLinkReachesTheSliceRow() {
  await openTrail(1);
  const back = screen.getByRole("link", { name: /Back to slice 1/ });
  expect(back.getAttribute("href")).toBe(sliceHref(WORK, "E1", 1));
}

async function noRailRowForTheTrail() {
  await openTrail(1);
  expect(document.querySelector(`nav a[href="${sliceTrailHref(WORK, 1)}"]`)).toBeNull();
}

describe("the build trail page", () => {
  it("holds the five items in order", holdsFiveItems);
  it("shows the design record as the index holds it", designRecordEqualsSource);
  it("shows each gate with its number, name and state", gatesEqualSource);
  it("shows the whole rubric of a closed slice", closedSliceShowsWholeRubric);
  it("shows the validator score and the attempts", validatorEqualsSource);
  it("keeps the human hours and the AI hours apart", hoursKeepHumanAndAiApart);
});

describe("the build trail page edges", () => {
  it("hides the rubric of an open slice, even when the data holds it", openSliceHidesRubric);
  it("reads not recorded when the slice has no hours entity", missingHoursEntityReadsNotRecorded);
  it("reads not recorded for a figure the report does not give", missingFigureReadsNotRecorded);
  it("states one absence line for an unknown slice number", unknownNShowsAbsenceLine);
  it("links back to the slice row on the epics page", backLinkReachesTheSliceRow);
  it("adds no rail row for the trail", noRailRowForTheTrail);
});

async function openEpics() {
  window.location.hash = `#/${WORK}/build/epics/E1/1`;
  render(<Shell />);
  await waitFor(() => expect(screen.getAllByRole("link", { name: "Open the build trail" }).length).toBeGreaterThan(0));
}

async function epicRowHoldsTheLink() {
  await openEpics();
  const link = screen.getAllByRole("link", { name: "Open the build trail" })[0];
  expect(link.tagName).toBe("A");
  expect(link.getAttribute("href")).toBe(sliceTrailHref(WORK, 1));
  expect(link.closest("button"), "the link is not inside the accordion button").toBeNull();
}

async function linkIsReachableByKeyboardAndPointer() {
  await openEpics();
  const link = screen.getAllByRole("link", { name: "Open the build trail" })[0];
  expect(link.getAttribute("tabindex")).not.toBe("-1");
  link.focus();
  expect(document.activeElement).toBe(link);
  fireEvent.click(link);
}

describe("the link from the epics page", () => {
  it("sits in the open slice row as a real anchor", epicRowHoldsTheLink);
  it("takes focus and a press", linkIsReachableByKeyboardAndPointer);
});
