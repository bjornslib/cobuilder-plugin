import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { EMPTY_PORTFOLIO_INDEX, OK_PORTFOLIO, OLD_INDEX, PORTFOLIO_INDEX } from "@/data/testSupport/portfolio";
import { installAdrs } from "./testSupport/App/fixtures";
import { workItemName } from "./testSupport/App/queries";
import { renderAt } from "./testSupport/App/render";
import { BOARD_DESIGNS } from "./testSupport/board/fixtures";
import { installJsdomStubs } from "./testSupport/jsdom";

beforeAll(installJsdomStubs);

beforeEach(() => {
  window.INDEX = PORTFOLIO_INDEX;
  window.DESIGNS = BOARD_DESIGNS;
  installAdrs();
});

afterEach(cleanup);

function portfolioLink(): HTMLElement | null {
  return screen.queryByRole("link", { name: "Portfolios" });
}

function presentLink(): HTMLElement {
  const link = portfolioLink();
  expect(link, "the top bar link named Portfolios").not.toBeNull();
  return link as HTMLElement;
}

async function shellReady(hash: string): Promise<void> {
  renderAt(hash);
  await waitFor(() => expect(screen.queryByRole("link", { name: "Kanban board" }), "the top bar draws").not.toBeNull());
}

async function rendersWithTheHref() {
  await shellReady("#/board");
  expect(presentLink().getAttribute("href")).toBe("#/portfolio");
}

async function rendersOnAWorkRoute() {
  await shellReady("#/beta/intent");
  expect(presentLink().getAttribute("href")).toBe("#/portfolio");
}

async function absentForAnEmptyEntity() {
  window.INDEX = EMPTY_PORTFOLIO_INDEX;
  await shellReady("#/board");
  expect(portfolioLink()).toBeNull();
}

async function absentForAnOldIndex() {
  window.INDEX = OLD_INDEX;
  await shellReady("#/board");
  expect(portfolioLink()).toBeNull();
}

describe("the top bar portfolio link renders", () => {
  it("for an index that holds a portfolio, with the href #/portfolio", rendersWithTheHref);
  it("on a work route too", rendersOnAWorkRoute);
  it("is absent for an index whose portfolio list is empty", absentForAnEmptyEntity);
  it("is absent for an index with no entities.portfolio", absentForAnOldIndex);
});

async function currentAt(hash: string) {
  await shellReady(hash);
  return presentLink().getAttribute("aria-current");
}

async function currentOnWork() {
  await shellReady("#/beta/intent");
  await waitFor(() => expect(workItemName()).toBe("beta"));
  expect(presentLink().getAttribute("aria-current")).toBeNull();
}

async function leavesKanbanUnmarked() {
  await shellReady("#/portfolio");
  expect(screen.queryByRole("link", { name: "Kanban board" })?.getAttribute("aria-current")).toBeNull();
}

async function opensTheList() {
  await shellReady("#/board");
  fireEvent.click(presentLink());
  await waitFor(() => expect(window.location.hash).toBe("#/portfolio"));
  await waitFor(() => expect(screen.queryByRole("heading", { name: /^Portfolios$/i }), "the list shows").not.toBeNull());
  expect(screen.queryByText(OK_PORTFOLIO.title)).not.toBeNull();
  expect(presentLink().getAttribute("aria-current")).toBe("page");
}

describe("the top bar portfolio link marks the page", () => {
  it("carries aria-current=page on #/portfolio", async () => expect(await currentAt("#/portfolio")).toBe("page"));
  it("carries aria-current=page on #/portfolio/<name>", async () => expect(await currentAt(`#/portfolio/${OK_PORTFOLIO.name}`)).toBe("page"));
  it("carries no aria-current on the board", async () => expect(await currentAt("#/board")).toBeNull());
  it("carries no aria-current on a work route", currentOnWork);
  it("leaves the Kanban link unmarked on a portfolio address", leavesKanbanUnmarked);
  it("opens the list when a person presses it", opensTheList);
});
