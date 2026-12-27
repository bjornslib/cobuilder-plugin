import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { resolvedJoinsOf } from "@/data/joins";
import { at } from "../testSupport/App/queries";
import { installAdrs } from "../testSupport/App/fixtures";
import { renderAt } from "../testSupport/App/render";
import { installJsdomStubs } from "../testSupport/jsdom";
import { boardColumn, openBoardAt, shownPair } from "../testSupport/board/queries";
import {
  AWAMS,
  AWAMS_DESIGNS,
  AWAMS_INDEX,
  BOARD_HASH,
  COLUMN_OF_WORD,
  LABELS,
  PAGE_HASH,
  SLICES_HASH,
  outcomeOf,
} from "../testSupport/portfolio/awams";
import { sliceItemsIn } from "../testSupport/portfolio/sliceQueries";

const EPIC_STATE_TITLE = /epic state/i;
const WORDS = Object.keys(COLUMN_OF_WORD);
const hrefOf = (epic: string): string => `#/${epic.split("/")[0]}/build/epics/${epic.split("/")[1]}`;

beforeAll(installJsdomStubs);
beforeEach(() => {
  window.INDEX = AWAMS_INDEX;
  window.DESIGNS = AWAMS_DESIGNS;
  installAdrs();
});
afterEach(cleanup);

async function openPage(): Promise<void> {
  renderAt(PAGE_HASH);
  await waitFor(() => expect(screen.queryByRole("heading", { level: 1, name: AWAMS.title }), "the page draws the title as its h1").not.toBeNull());
}

function linkOf(epic: string): HTMLElement {
  const link = screen.queryAllByRole("link").find((one) => one.getAttribute("href") === hrefOf(epic));
  expect(link, `a link to the epic page of ${epic}`).toBeTruthy();
  return link as HTMLElement;
}

function pageStateOf(epic: string): string {
  const chips = within(linkOf(epic)).queryAllByTitle(EPIC_STATE_TITLE);
  expect(chips, `one state chip on the row of ${epic}`).toHaveLength(1);
  return (chips[0].textContent ?? "").trim();
}

function holdsOnly(node: HTMLElement | null, own: string, others: string[]): boolean {
  return node !== null && (node.textContent ?? "").includes(own) && !others.some((other) => (node.textContent ?? "").includes(other));
}

function epicPageStateOf(epic: string): string {
  const own = outcomeOf(epic);
  const others = AWAMS.epics.map((one) => outcomeOf(one.id)).filter((one) => one !== own);
  const chip = screen.queryAllByTitle(EPIC_STATE_TITLE).find((one) => {
    let node: HTMLElement | null = one;
    while (node && !(node.textContent ?? "").includes(own)) node = node.parentElement;
    return holdsOnly(node, own, others);
  });
  expect(chip, `the state chip of ${epic} on the epic page`).toBeTruthy();
  return (chip?.textContent ?? "").trim();
}

function cardOf(epic: string): HTMLElement | undefined {
  const [member, id] = epic.split("/");
  const label = COLUMN_OF_WORD[AWAMS.epics.find((one) => one.id === epic)?.state as string];
  const named = new RegExp(`(^|[^A-Za-z0-9])${id}($|[^A-Za-z0-9])`);
  const cards = Array.from((boardColumn(label) as HTMLElement).querySelectorAll<HTMLElement>("li")).filter((item) => item.querySelector("li") === null);
  return cards.find((card) => named.test(card.textContent ?? "") && (card.textContent ?? "").includes(member));
}

function cardStateOf(epic: string): string {
  const card = cardOf(epic);
  expect(card, `the card of ${epic} sits in its column`).toBeDefined();
  const text = card?.textContent ?? "";
  const word = [...WORDS].sort((a, b) => b.length - a.length).find((one) => text.includes(one));
  expect(word, `a state word on the card of ${epic}`).toBeTruthy();
  return word as string;
}

function joinStateOf(epic: string): string {
  const entity = AWAMS_INDEX.entities.epic.find((one) => one.id === epic);
  return resolvedJoinsOf(AWAMS_INDEX).epicState(entity as NonNullable<typeof entity>).state;
}

async function pageShowsTheStateOfEachEpic() {
  await openPage();
  for (const epic of AWAMS.epics) expect(pageStateOf(epic.id), `the page state of ${epic.id}`).toBe(epic.state);
}

async function boardShowsTheStateOfEachEpic() {
  await openBoardAt(BOARD_HASH);
  for (const epic of AWAMS.epics) expect(cardStateOf(epic.id), `the board state of ${epic.id}`).toBe(epic.state);
}

async function boardPlacesEachEpicInItsColumn() {
  await openBoardAt(BOARD_HASH);
  expect(screen.getAllByRole("heading", { level: 3 }).map((one) => one.textContent)).toEqual(LABELS);
  for (const label of LABELS) {
    const ids = AWAMS.epics.filter((one) => COLUMN_OF_WORD[one.state] === label).map((one) => one.id);
    expect(screen.queryByRole("region", { name: `${label} ${ids.length}` }), `the column ${label} holds ${ids.length}`).not.toBeNull();
    for (const id of ids) expect(cardOf(id), `${id} sits in ${label}`).toBeDefined();
  }
}

async function boardShowsAnEmptyPlannedColumn() {
  await openBoardAt(BOARD_HASH);
  expect(screen.queryByRole("region", { name: "Planned 0" }), "Planned shows with no card").not.toBeNull();
}

async function joinEqualsTheEntityForEachEpic() {
  for (const epic of AWAMS.epics) {
    expect(AWAMS_INDEX.joins.epic_status[epic.id], `joins.epic_status of ${epic.id}`).toBe(epic.state);
    expect(joinStateOf(epic.id), `the join read of ${epic.id}`).toBe(epic.state);
  }
}

async function backToThePage(): Promise<void> {
  at(PAGE_HASH);
  await waitFor(() => expect(screen.queryByRole("heading", { level: 1, name: AWAMS.title })).not.toBeNull());
}

async function openEpicPageOf(epic: string): Promise<void> {
  fireEvent.click(linkOf(epic));
  await waitFor(() => expect(window.location.hash).toBe(hrefOf(epic)));
  await waitFor(() => expect(screen.queryAllByTitle(EPIC_STATE_TITLE).length).toBeGreaterThan(0));
}

async function epicPageShowsTheSameState() {
  await openPage();
  for (const epic of AWAMS.epics) {
    const onPage = pageStateOf(epic.id);
    await openEpicPageOf(epic.id);
    expect(epicPageStateOf(epic.id), `the epic page state of ${epic.id}`).toBe(onPage);
    expect(onPage).toBe(joinStateOf(epic.id));
    await backToThePage();
  }
}

async function pageBoardAndJoinShowOneStateForEachEpic() {
  await openPage();
  const onPage = Object.fromEntries(AWAMS.epics.map((epic) => [epic.id, pageStateOf(epic.id)]));
  cleanup();
  await openBoardAt(BOARD_HASH);
  for (const epic of AWAMS.epics) {
    expect(cardStateOf(epic.id), `board against page for ${epic.id}`).toBe(onPage[epic.id]);
    expect(onPage[epic.id], `page against join for ${epic.id}`).toBe(joinStateOf(epic.id));
  }
}

async function boardCardLinksToTheEpicPageOfTheRow() {
  await openBoardAt(BOARD_HASH);
  for (const epic of AWAMS.epics) {
    const hrefs = within(cardOf(epic.id) as HTMLElement).queryAllByRole("link").map((one) => one.getAttribute("href"));
    expect(hrefs, `the card of ${epic.id} links to its epic page`).toContain(hrefOf(epic.id));
  }
}

async function boardCountsEveryEpicOfTheEntity() {
  await openBoardAt(BOARD_HASH);
  const count = AWAMS.epics.length;
  expect(shownPair(/^epics$/i)).toBe(`${count} of ${count}`);
}

async function sliceGrainListsEachSliceOnceInTheColumnOfItsState() {
  await openBoardAt(SLICES_HASH);
  for (const row of AWAMS.slices) {
    expect(screen.queryAllByText(row.title), `${row.title} shows once`).toHaveLength(1);
    const label = COLUMN_OF_WORD[row.state];
    expect(sliceItemsIn(label).some((item) => (item.textContent ?? "").includes(row.title)), `${row.title} sits in ${label}`).toBe(true);
  }
}

describe("the AWAMS-shaped entity on the page, on the board, and in the joins", () => {
  it("shows the state of each epic on the portfolio page", pageShowsTheStateOfEachEpic);
  it("shows the state of each epic on the scoped board", boardShowsTheStateOfEachEpic);
  it("places each epic in the column of its word, in five columns", boardPlacesEachEpicInItsColumn);
  it("shows the Planned column with no card", boardShowsAnEmptyPlannedColumn);
  it("holds one word in joins.epic_status for each counted epic", joinEqualsTheEntityForEachEpic);
  it("shows the same state on the epic page that the row shows", epicPageShowsTheSameState);
  it("shows one state for each epic on the page, on the board, and in the join", pageBoardAndJoinShowOneStateForEachEpic);
  it("links each board card to the epic page that the row opens", boardCardLinksToTheEpicPageOfTheRow);
  it("shows every epic row of the entity in the epic count", boardCountsEveryEpicOfTheEntity);
  it("lists each slice once with the Cards switch, in the column of its state", sliceGrainListsEachSliceOnceInTheColumnOfItsState);
});
