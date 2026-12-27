import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { resolvedJoinsOf } from "@/data/joins";
import { EPIC_OUTCOMES, PAGE_INDEX, PAGE_NAME, PAGE_TITLE } from "@/data/testSupport/portfolio/page";
import { at } from "../testSupport/App/queries";
import { epicLink, openPage, rowOf, usePageFixture } from "../testSupport/portfolio/page";

usePageFixture();

const EPIC_STATE_TITLE = /epic state/i;
const WORDS = ["merged by pull request", "in progress", "validated", "integrated", "merged", "planned", "unknown", "cut"];

function rowStateOf(epic: string): string {
  const text = rowOf(epic).textContent ?? "";
  const word = WORDS.find((one) => text.includes(one));
  expect(word, `a state word on the row of ${epic}`).toBeTruthy();
  return word as string;
}

function holdsOnly(node: HTMLElement | null, own: string, others: string[]): boolean {
  return node !== null && !others.some((other) => (node.textContent ?? "").includes(other)) && (node.textContent ?? "").includes(own);
}

function epicPageStateOf(epic: string): string {
  const own = EPIC_OUTCOMES[epic];
  const others = Object.values(EPIC_OUTCOMES).filter((one) => one !== own);
  const chip = screen.queryAllByTitle(EPIC_STATE_TITLE).find((one) => {
    let node: HTMLElement | null = one;
    while (node && !(node.textContent ?? "").includes(own)) node = node.parentElement;
    return holdsOnly(node, own, others);
  });
  expect(chip, `the state chip of ${epic} on the epic page`).toBeTruthy();
  return (chip?.textContent ?? "").trim();
}

function joinStateOf(epicId: string): string {
  const epic = PAGE_INDEX.entities.epic.find((one) => one.id === epicId);
  return resolvedJoinsOf(PAGE_INDEX).epicState(epic as NonNullable<typeof epic>).state;
}

async function clickRow(epic: string): Promise<void> {
  fireEvent.click(epicLink(epic));
  await waitFor(() => expect(window.location.hash).toBe(`#/beta/build/epics/${epic}`));
}

async function writesTheEpicAddress() {
  await openPage();
  await clickRow("E2");
}

async function opensTheEpicPage() {
  await openPage();
  await clickRow("E2");
  await waitFor(() => expect(screen.queryAllByTitle(EPIC_STATE_TITLE).length).toBeGreaterThan(0));
  expect(screen.queryByRole("heading", { level: 1, name: PAGE_TITLE }), "the portfolio page has gone").toBeNull();
}

async function showsOneStateOnBothPages(epic: string) {
  await openPage();
  const onPage = rowStateOf(epic);
  await clickRow(epic);
  await waitFor(() => expect(screen.queryAllByTitle(EPIC_STATE_TITLE).length).toBeGreaterThan(0));
  expect(epicPageStateOf(epic), `the state of ${epic} on the epic page`).toBe(onPage);
  expect(onPage, `the state of ${epic} equals the join`).toBe(joinStateOf(`beta/${epic}`));
}

async function equalsTheJoinForEachRow() {
  await openPage();
  for (const epic of ["E1", "E2", "E3"]) expect(rowStateOf(epic)).toBe(joinStateOf(`beta/${epic}`));
}

async function returnsToTheSamePage() {
  await openPage();
  await clickRow("E1");
  at(`#/portfolio/${PAGE_NAME}`);
  await waitFor(() => expect(screen.queryByRole("heading", { level: 1, name: PAGE_TITLE })).not.toBeNull());
  expect(epicLink("E1")).toBeTruthy();
}

async function drawsThePageOnAMount() {
  await openPage();
  expect(window.location.hash).toBe(`#/portfolio/${PAGE_NAME}`);
  expect(screen.queryByRole("heading", { name: /^Portfolios$/i }), "the page is not the list").toBeNull();
}

describe("the portfolio page route", () => {
  it("writes #/<program>/build/epics/<epic> when a person clicks an epic row", writesTheEpicAddress);
  it("opens the epic page and leaves the portfolio page", opensTheEpicPage);
  it("shows one merged state for an epic on the page and on the epic page", () => showsOneStateOnBothPages("E1"));
  it("shows one in progress state for an epic on the page and on the epic page", () => showsOneStateOnBothPages("E2"));
  it("shows on each row the state that resolvedJoinsOf gives for the same epic", equalsTheJoinForEachRow);
  it("draws the page again when the address goes back to it", returnsToTheSamePage);
  it("draws the same page when the app mounts on the address", drawsThePageOnAMount);
});
