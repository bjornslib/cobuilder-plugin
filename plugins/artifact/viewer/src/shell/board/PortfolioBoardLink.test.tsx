import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PAGE_NAME } from "@/data/testSupport/portfolio/page";
import { boardColumn } from "../testSupport/board/queries";
import { cardsIn } from "../testSupport/portfolio/boardQueries";
import { openPage, usePageFixture } from "../testSupport/portfolio/page";

usePageFixture();

const BOARD_HREF = `#/board?portfolio=${PAGE_NAME}`;

function linkTo(href: string): HTMLElement | undefined {
  return screen.queryAllByRole("link").find((one) => one.getAttribute("href") === href);
}

function press(href: string): void {
  const link = linkTo(href);
  expect(link, `a link to ${href}`).toBeDefined();
  fireEvent.click(link as HTMLElement);
}

async function linksToTheScopedBoard() {
  await openPage();
  expect(linkTo(BOARD_HREF), "a link to the scoped board").toBeDefined();
}

async function opensTheScopedBoard() {
  await openPage();
  press(BOARD_HREF);
  await waitFor(() => expect(window.location.hash).toBe(BOARD_HREF));
  await waitFor(() => expect(boardColumn("Planned"), "the board draws its columns").not.toBeNull());
  expect(screen.queryByRole("heading", { level: 1, name: "Kanban board" })).not.toBeNull();
}

async function linksEachMemberToTheNarrowedBoard() {
  await openPage();
  for (const program of ["beta", "plan-only", "quiet"]) {
    expect(linkTo(`${BOARD_HREF}&member=${program}`), `a link for ${program}`).toBeDefined();
  }
}

async function opensTheBoardOfOneMember() {
  await openPage();
  press(`${BOARD_HREF}&member=beta`);
  await waitFor(() => expect(window.location.hash).toBe(`${BOARD_HREF}&member=beta`));
  await waitFor(() => expect(boardColumn("Planned"), "the board draws its columns").not.toBeNull());
  const held = ["Planned", "In progress", "Done", "Unknown", "Cut"].flatMap((label) => cardsIn(label));
  expect(held.length, "the board holds the epics of beta").toBeGreaterThan(0);
  expect(held.every((card) => (card.textContent ?? "").includes("beta"))).toBe(true);
}

describe("the link from the portfolio page to the scoped board", () => {
  it("links the page to the scoped board", linksToTheScopedBoard);
  it("opens the scoped board on a press", opensTheScopedBoard);
  it("links each member to the narrowed board", linksEachMemberToTheNarrowedBoard);
  it("opens the board of one member on a press", opensTheBoardOfOneMember);
});
