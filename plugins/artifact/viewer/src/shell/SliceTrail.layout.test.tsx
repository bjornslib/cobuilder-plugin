/**
 * Slice N17, second review: the build trail keeps its Validator score panel as short as
 * its content, and the link to the trail opens by keyboard through the two accordions.
 */

import { render, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import Shell from "./App";
import { WORK } from "./testSupport/SliceTrail/fixtures";
import { item, openTrail, useTrailRecords } from "./testSupport/SliceTrail/page";

useTrailRecords();

const LINK = { name: "Open the build trail" };

async function validatorPanelDoesNotFillTheRow() {
  await openTrail(1);
  const tile = item("validator").closest("section")?.parentElement;
  expect(tile, "the Validator score panel sits in a tile").toBeTruthy();
  expect(tile?.className).toContain("self-start");
  expect(item("validator").closest("section")?.className).not.toContain("flex-1");
}

async function hoursGroupsShareARowInAWideTile() {
  await openTrail(1);
  const hours = item("hours");
  expect(hours.className).toContain("grid-cols-2");
  expect(hours.children).toHaveLength(2);
}

function buttonOf(text: RegExp): HTMLButtonElement {
  const found = Array.from(document.querySelectorAll<HTMLButtonElement>("button[aria-expanded]")).find((b) => text.test(b.textContent ?? ""));
  expect(found, `a row button reads ${text}`).toBeTruthy();
  return found as HTMLButtonElement;
}

function panelOf(button: HTMLButtonElement): HTMLElement {
  return document.getElementById(button.getAttribute("aria-controls") ?? "") as HTMLElement;
}

interface Row {
  sliceButton: HTMLButtonElement;
  epicButton: HTMLButtonElement;
  epicRegion: HTMLElement;
  link: HTMLElement;
}

function rowOfFirstSlice(): Row {
  const sliceButton = buttonOf(/First slice/);
  const epicRegion = sliceButton.closest<HTMLElement>("[role=region]") as HTMLElement;
  const epicButton = document.getElementById(epicRegion.getAttribute("aria-labelledby") ?? "") as HTMLButtonElement;
  return { sliceButton, epicButton, epicRegion, link: within(panelOf(sliceButton)).getByRole("link", LINK) };
}

function pressByKeyboard(button: HTMLButtonElement) {
  button.focus();
  expect(document.activeElement).toBe(button);
  button.click();
}

async function openClosedEpics(): Promise<Row> {
  window.location.hash = `#/${WORK}/build/epics`;
  render(<Shell />);
  await waitFor(() => expect(buttonOf(/First slice/)).toBeTruthy());
  return rowOfFirstSlice();
}

async function linkOpensByKeyboardThroughBothAccordions() {
  const { sliceButton, epicButton, epicRegion, link } = await openClosedEpics();
  expect(link.closest("[inert]"), "both accordions start closed").not.toBeNull();
  pressByKeyboard(epicButton);
  await waitFor(() => expect(epicRegion.hasAttribute("inert")).toBe(false));
  expect(link.closest("[inert]"), "the closed slice row keeps the link inert").not.toBeNull();
  pressByKeyboard(sliceButton);
  await waitFor(() => expect(link.closest("[inert]")).toBeNull());
  link.focus();
  expect(document.activeElement).toBe(link);
}

describe("the Validator score and the Hours panels", () => {
  it("keeps the Validator score panel at its own height", validatorPanelDoesNotFillTheRow);
  it("puts the human hours and the AI hours side by side in a wide tile", hoursGroupsShareARowInAWideTile);
});

describe("the link to the build trail", () => {
  it("opens by keyboard through the epic row and the slice row", linkOpensByKeyboardThroughBothAccordions);
});
