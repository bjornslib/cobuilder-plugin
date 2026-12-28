import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { EMPTY_PORTFOLIO_INDEX, EMPTY_REASON, INVALID_PORTFOLIO, OK_PORTFOLIO, OLD_INDEX, PORTFOLIO_INDEX } from "@/data/testSupport/portfolio";
import { loadModule } from "@/data/testSupport/portfolio/load";
import { installAdrs } from "../testSupport/App/fixtures";
import { renderAt } from "../testSupport/App/render";
import { BOARD_DESIGNS } from "../testSupport/board/fixtures";
import { installJsdomStubs } from "../testSupport/jsdom";

interface ListRow {
  name: string;
  title: string;
  outcome: string;
  status: string;
  href: string;
  counts: Record<string, number> | null;
}
interface ListModel {
  rows: ListRow[];
  emptyReason: string | null;
}
interface ModelModule {
  portfolioListModelOf: (rows: { portfolios: unknown[] }) => ListModel;
}

const SEVEN_STATES = ["cut", "merged", "integrated", "validated", "in progress", "planned", "unknown"];

beforeAll(installJsdomStubs);

beforeEach(() => {
  window.INDEX = PORTFOLIO_INDEX;
  window.DESIGNS = BOARD_DESIGNS;
  installAdrs();
});

afterEach(cleanup);

async function modelOf(portfolios: unknown[]): Promise<ListModel> {
  const { portfolioListModelOf } = await loadModule<ModelModule>("shell/portfolio/portfolioModel");
  return portfolioListModelOf({ portfolios });
}

async function holdsOneRowEach() {
  const model = await modelOf([OK_PORTFOLIO, INVALID_PORTFOLIO]);
  expect(model.rows.map((one) => one.name)).toEqual(["awams-pov", "legacy-sn"]);
  expect(model.rows[0]).toMatchObject({ title: OK_PORTFOLIO.title, outcome: OK_PORTFOLIO.outcome, status: "ok" });
  expect(model.rows[1]).toMatchObject({ title: INVALID_PORTFOLIO.title, outcome: INVALID_PORTFOLIO.outcome, status: "invalid" });
}

async function givesTheHref() {
  const model = await modelOf([OK_PORTFOLIO, INVALID_PORTFOLIO]);
  expect(model.rows.map((one) => one.href)).toEqual(["#/portfolio/awams-pov", "#/portfolio/legacy-sn"]);
}

async function givesTheCounts() {
  const model = await modelOf([OK_PORTFOLIO, INVALID_PORTFOLIO]);
  expect(Object.keys(model.rows[0].counts ?? {}).sort()).toEqual([...SEVEN_STATES].sort());
  expect(model.rows[1].counts).toBeNull();
}

async function holdsNoReasonWithARow() {
  expect((await modelOf([OK_PORTFOLIO])).emptyReason).toBeNull();
}

async function holdsTheEmptyReason() {
  const model = await modelOf([]);
  expect(model.rows).toEqual([]);
  expect(model.emptyReason).toBe(EMPTY_REASON);
}

describe("the list model", () => {
  it("holds one row for each portfolio with its name, title, outcome, and status", holdsOneRowEach);
  it("gives each row the href of its portfolio address", givesTheHref);
  it("gives a valid portfolio the seven state counts and an invalid one no counts", givesTheCounts);
  it("holds no empty reason when a portfolio exists", holdsNoReasonWithARow);
  it("holds no row and the empty reason when no portfolio exists", holdsTheEmptyReason);
});

function listHeading(): HTMLElement | null {
  return screen.queryByRole("heading", { name: /^Portfolios$/i });
}

async function openList(hash = "#/portfolio"): Promise<void> {
  renderAt(hash);
  await waitFor(() => expect(listHeading(), "the list draws its heading").not.toBeNull());
}

function rowLink(title: string): HTMLElement {
  const link = screen.queryAllByRole("link").find((one) => (one.textContent ?? "").includes(title));
  expect(link, `a link that holds the title "${title}"`).toBeTruthy();
  return link as HTMLElement;
}

function rowOf(title: string): HTMLElement {
  const row = rowLink(title).closest("li");
  expect(row, "each portfolio sits in a list item").not.toBeNull();
  return row as HTMLElement;
}

async function keepsTheAddress() {
  await openList();
  expect(window.location.hash).toBe("#/portfolio");
}

async function showsTitles() {
  await openList();
  expect(screen.queryByText(OK_PORTFOLIO.title)).not.toBeNull();
  expect(screen.queryByText(INVALID_PORTFOLIO.title)).not.toBeNull();
}

async function showsOutcomes() {
  await openList();
  expect(screen.queryByText(OK_PORTFOLIO.outcome)).not.toBeNull();
  expect(screen.queryByText(INVALID_PORTFOLIO.outcome)).not.toBeNull();
}

async function linksEachRow() {
  await openList();
  expect(rowLink(OK_PORTFOLIO.title).getAttribute("href")).toBe("#/portfolio/awams-pov");
  expect(rowLink(INVALID_PORTFOLIO.title).getAttribute("href")).toBe("#/portfolio/legacy-sn");
}

async function showsTheInvalidStatus() {
  await openList();
  const row = rowOf(INVALID_PORTFOLIO.title);
  expect(within(row).queryByText(/invalid/i), "the status chip").not.toBeNull();
  expect(row.textContent).toContain(INVALID_PORTFOLIO.reason);
}

async function showsNoInvalidOnAValidRow() {
  await openList();
  expect(rowOf(OK_PORTFOLIO.title).textContent ?? "").not.toMatch(/invalid/i);
}

async function hidesTheRail() {
  await openList();
  expect(screen.queryByRole("navigation", { name: "Work sections" })).toBeNull();
}

async function readsTheTrailingSlash() {
  await openList("#/portfolio/");
  expect(screen.queryByText(OK_PORTFOLIO.title)).not.toBeNull();
}

async function noticesAnUnknownName() {
  await openList("#/portfolio/nope");
  expect(screen.queryByText(OK_PORTFOLIO.title), "the list shows").not.toBeNull();
  const notice = screen.queryAllByRole("status").find((one) => (one.textContent ?? "").includes("nope"));
  expect(notice, "a status notice names the value nope").toBeTruthy();
}

describe("the list page", () => {
  it("shows the heading Portfolios at #/portfolio and keeps the address", keepsTheAddress);
  it("shows the title of each portfolio", showsTitles);
  it("shows the outcome of each portfolio", showsOutcomes);
  it("gives each portfolio one link to #/portfolio/<name>", linksEachRow);
  it("shows the status invalid and the reason for an invalid portfolio", showsTheInvalidStatus);
  it("shows no invalid status on a valid portfolio", showsNoInvalidOnAValidRow);
  it("hides the work rail, because the list names no work item", hidesTheRail);
  it("reads #/portfolio/ as the list", readsTheTrailingSlash);
  it("shows the list and a notice that names an unknown portfolio", noticesAnUnknownName);
});

function portfolioLinks(): HTMLElement[] {
  return screen.queryAllByRole("link").filter((one) => (one.getAttribute("href") ?? "").startsWith("#/portfolio/"));
}

async function emptyForAnEmptyEntity() {
  window.INDEX = EMPTY_PORTFOLIO_INDEX;
  await openList();
  expect(screen.queryByText(EMPTY_REASON)).not.toBeNull();
  expect(portfolioLinks()).toHaveLength(0);
}

async function emptyForAnOldIndex() {
  window.INDEX = OLD_INDEX;
  await openList();
  expect(screen.queryByText(EMPTY_REASON)).not.toBeNull();
}

async function notEmptyWithAPortfolio() {
  await openList();
  expect(screen.queryByText(EMPTY_REASON)).toBeNull();
}

describe("the list page with no portfolio", () => {
  it("shows the empty state with its reason when the index holds an empty entity", emptyForAnEmptyEntity);
  it("shows the empty state for an index from before schema 1.7", emptyForAnOldIndex);
  it("does not show the empty state when the index holds a portfolio", notEmptyWithAPortfolio);
});
