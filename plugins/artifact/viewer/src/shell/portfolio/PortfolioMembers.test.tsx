import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LEFT_REASON, NO_EPIC_TEXT } from "@/data/testSupport/portfolio/page";
import { epicLink, memberHeading, memberSection, openPage, rowOf, usePageFixture } from "../testSupport/portfolio/page";

usePageFixture();

async function showsOneRowForEachEpic() {
  await openPage();
  const beta = memberSection("beta");
  expect(within(beta).queryAllByRole("link")).toHaveLength(3);
  for (const epic of ["E1", "E2", "E3"]) expect(beta.contains(epicLink(epic)), `the row of ${epic} sits under beta`).toBe(true);
}

async function showsStateMarksAndEvidenceOnARow() {
  await openPage();
  const text = rowOf("E2").textContent ?? "";
  for (const word of ["in progress", "partial merge", "table drift", "integration branch"]) expect(text, `the row of E2 holds ${word}`).toContain(word);
  expect(rowOf("E1").textContent).toContain("merged");
  expect(rowOf("E3").textContent).toContain("planned");
}

async function makesTheRowOneLink() {
  await openPage();
  expect(epicLink("E2").closest("li"), "the link sits in the row").toBe(rowOf("E2"));
}

async function showsAPlanFolderRowWithNoLink() {
  await openPage();
  const row = rowOf("E9");
  expect(within(row).queryAllByRole("link"), "the row has no link").toHaveLength(0);
  for (const word of ["validated", "integrated", "integration branch"]) expect(row.textContent).toContain(word);
  const titled = row.hasAttribute("title") ? row : row.querySelector("[title]");
  expect((titled?.getAttribute("title") ?? "").trim(), "a title that says why the row has no link").not.toBe("");
  expect(screen.queryAllByRole("link").filter((one) => (one.getAttribute("href") ?? "").startsWith("#/plan-only"))).toHaveLength(0);
}

async function showsTheEmptyMember() {
  await openPage();
  expect(memberSection("quiet").textContent).toContain(NO_EPIC_TEXT);
  expect(memberSection("beta").textContent).not.toContain(NO_EPIC_TEXT);
}

async function showsALeftMemberUnderLeft() {
  await openPage();
  const label = screen.queryAllByText(/^Left( members)?$/i)[0];
  const left = screen.queryByText(/old-sn/);
  expect(label, "a Left label").toBeTruthy();
  expect(left, "the name of the member that left").not.toBeNull();
  expect(label.compareDocumentPosition(left as Node) & Node.DOCUMENT_POSITION_FOLLOWING, "the name follows the Left label").toBeTruthy();
  expect(document.body.textContent).toContain(LEFT_REASON);
  expect(screen.queryAllByRole("heading", { level: 2 }).some((one) => (one.textContent ?? "").includes("old-sn")), "no member head").toBe(false);
}

function toggleOf(program: string): HTMLElement {
  const toggle = within(memberSection(program)).queryAllByRole("button").find((one) => one.hasAttribute("aria-expanded"));
  expect(toggle, `a toggle with aria-expanded in the head of ${program}`).toBeTruthy();
  return toggle as HTMLElement;
}

const betaLinks = () => screen.queryAllByRole("link").filter((one) => (one.getAttribute("href") ?? "").startsWith("#/beta/build/epics/"));

async function expandsEachMemberByDefault() {
  await openPage();
  expect(toggleOf("beta").getAttribute("aria-expanded")).toBe("true");
  expect(betaLinks()).toHaveLength(3);
}

async function collapsesAndExpandsAMember() {
  await openPage();
  fireEvent.click(toggleOf("beta"));
  await waitFor(() => expect(toggleOf("beta").getAttribute("aria-expanded")).toBe("false"));
  expect(betaLinks()).toHaveLength(0);
  expect(memberHeading("plan-only"), "the other members stay").toBeTruthy();
  fireEvent.click(toggleOf("beta"));
  await waitFor(() => expect(toggleOf("beta").getAttribute("aria-expanded")).toBe("true"));
  expect(betaLinks()).toHaveLength(3);
}

describe("the member table", () => {
  it("shows one epic row under each member that counts the epic", showsOneRowForEachEpic);
  it("shows the state, the marks, and the evidence on an epic row", showsStateMarksAndEvidenceOnARow);
  it("makes each epic row of a design member one link to its epic page", makesTheRowOneLink);
  it("shows the epic row of a plan folder with no link and a title that says why", showsAPlanFolderRowWithNoLink);
  it("says that a member with no epic counts none", showsTheEmptyMember);
  it("lists a member that left under Left, with its reason", showsALeftMemberUnderLeft);
  it("expands each member by default", expandsEachMemberByDefault);
  it("collapses and expands the epic rows of a member with its head toggle", collapsesAndExpandsAMember);
});
