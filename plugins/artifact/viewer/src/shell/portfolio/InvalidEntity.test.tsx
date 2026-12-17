import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { portfolioRowsOf } from "@/data/portfolio";
import { installAdrs } from "../testSupport/App/fixtures";
import { renderAt } from "../testSupport/App/render";
import { boardColumn, found } from "../testSupport/board/queries";
import { installJsdomStubs } from "../testSupport/jsdom";
import { AWAMS, AWAMS_DESIGNS, AWAMS_NAME } from "../testSupport/portfolio/awams";
import { FOLD_INVALID, FOLD_INVALID_NAME, MIXED_INDEX } from "../testSupport/portfolio/invalid";
import { loadModule } from "@/data/testSupport/portfolio/load";

/** Slice repair R1: the index entity of an invalid portfolio file, as the fold writes it, must not stop any page. */

interface Model {
  portfolioListModelOf: (rows: unknown) => { rows: Array<{ name: string; status: string; reason: string | null }> };
  portfolioPageModelOf: (rows: unknown, ids: ReadonlySet<string>, name: string) => { status: string; reason: string | null } | null;
}

const designIds = new Set(Object.keys(AWAMS_DESIGNS));
const modelOf = () => loadModule<Model>("shell/portfolio/portfolioModel");

beforeAll(installJsdomStubs);
beforeEach(() => {
  window.INDEX = MIXED_INDEX;
  window.DESIGNS = AWAMS_DESIGNS;
  installAdrs();
});
afterEach(cleanup);

const bodyText = () => document.body.textContent ?? "";

async function listModelHoldsBothRows() {
  const { portfolioListModelOf } = await modelOf();
  const rows = portfolioListModelOf(portfolioRowsOf(MIXED_INDEX)).rows;
  expect(rows.map((row) => [row.name, row.status])).toEqual([[AWAMS_NAME, "ok"], [FOLD_INVALID_NAME, "invalid"]]);
  expect(rows[1].reason).toBe(FOLD_INVALID.reason);
}

async function pageModelOfTheValidPortfolioReadsWithAnInvalidSibling() {
  const { portfolioPageModelOf } = await modelOf();
  const model = portfolioPageModelOf(portfolioRowsOf(MIXED_INDEX), designIds, AWAMS_NAME);
  expect(model?.status).toBe("ok");
}

async function pageModelOfTheInvalidPortfolioReadsWithItsReason() {
  const { portfolioPageModelOf } = await modelOf();
  const model = portfolioPageModelOf(portfolioRowsOf(MIXED_INDEX), designIds, FOLD_INVALID_NAME);
  expect(model).toMatchObject({ status: "invalid", reason: FOLD_INVALID.reason });
}

async function listPageShowsBothRows() {
  renderAt("#/portfolio");
  await found(() => (bodyText().includes(AWAMS.title) ? document.body : null), "the list draws the valid title");
  expect(bodyText()).toContain(FOLD_INVALID.reason as string);
  expect(screen.queryAllByRole("link").some((one) => one.getAttribute("href") === `#/portfolio/${FOLD_INVALID_NAME}`)).toBe(true);
}

async function validPageDrawsBesideAnInvalidSibling() {
  renderAt(`#/portfolio/${AWAMS_NAME}`);
  await waitFor(() => expect(screen.queryByRole("heading", { level: 1, name: AWAMS.title }), "the valid page draws its title").not.toBeNull());
}

async function invalidPageDrawsItsReason() {
  renderAt(`#/portfolio/${FOLD_INVALID_NAME}`);
  await waitFor(() => expect(screen.queryByRole("heading", { level: 1, name: FOLD_INVALID.title }), "the invalid page draws its title").not.toBeNull());
  expect(bodyText()).toContain(FOLD_INVALID.reason as string);
}

async function scopedBoardOfTheInvalidPortfolioShowsTheReason() {
  renderAt(`#/board?portfolio=${FOLD_INVALID_NAME}`);
  await found(() => (bodyText().includes(FOLD_INVALID.reason as string) ? document.body : null), "the board shows the reason");
  expect(boardColumn("Planned"), "the reason replaces the columns").toBeNull();
}

async function scopedBoardOfTheValidPortfolioDrawsBesideAnInvalidSibling() {
  renderAt(`#/board?portfolio=${AWAMS_NAME}`);
  await waitFor(() => expect(boardColumn("Planned"), "the board draws its columns").not.toBeNull());
}

describe("an invalid portfolio as the fold writes it, beside a valid portfolio", () => {
  it("lists both portfolios in the list model", listModelHoldsBothRows);
  it("reads the page model of the valid portfolio", pageModelOfTheValidPortfolioReadsWithAnInvalidSibling);
  it("reads the page model of the invalid portfolio with its reason", pageModelOfTheInvalidPortfolioReadsWithItsReason);
  it("draws the list page with both rows", listPageShowsBothRows);
  it("draws the page of the valid portfolio", validPageDrawsBesideAnInvalidSibling);
  it("draws the page of the invalid portfolio with its reason", invalidPageDrawsItsReason);
  it("shows the reason on the scoped board of the invalid portfolio", scopedBoardOfTheInvalidPortfolioShowsTheReason);
  it("draws the scoped board of the valid portfolio", scopedBoardOfTheValidPortfolioDrawsBesideAnInvalidSibling);
});
