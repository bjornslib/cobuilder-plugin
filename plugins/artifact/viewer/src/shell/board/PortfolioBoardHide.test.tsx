import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { installJsdomStubs } from "../testSupport/jsdom";
import { boardColumn, found, openBoardAt } from "../testSupport/board/queries";
import { FIVE_COLUMN_INDEX, SCOPED_HASH } from "../testSupport/portfolio/board";
import { columnRegions, use } from "../testSupport/portfolio/boardQueries";

beforeAll(installJsdomStubs);
beforeEach(() => use(FIVE_COLUMN_INDEX));
afterEach(cleanup);

const hide = () => screen.queryByRole<HTMLButtonElement>("button", { name: "Hide Cut" });
const rail = () => screen.queryByRole("button", { name: "Show Cut, 1 epic" });

async function hidesAColumnToARail() {
  await openBoardAt(SCOPED_HASH);
  fireEvent.click(await found(hide, "the Hide button of Cut"));
  await waitFor(() => expect(window.location.hash).toBe(`${SCOPED_HASH}&hide=cut`));
  await found(rail, "the rail of Cut");
  expect(boardColumn("Cut"), "Cut collapses to a rail").toBeNull();
}

async function showsAColumnAgain() {
  await openBoardAt(`${SCOPED_HASH}&hide=cut`);
  fireEvent.click(await found(rail, "the rail of Cut"));
  await waitFor(() => expect(boardColumn("Cut")).not.toBeNull());
  expect(window.location.hash).toBe(SCOPED_HASH);
}

async function refusesToHideTheLastColumn() {
  await openBoardAt(`${SCOPED_HASH}&hide=planned,in_progress,done,unknown,cut`);
  expect(columnRegions(), "one column stays visible").toHaveLength(1);
  expect(boardColumn("Cut"), "the last column of the order stays visible").not.toBeNull();
  expect(hide()?.disabled, "the last Hide button is disabled").toBe(true);
}

describe("hiding a column of the scoped board", () => {
  it("collapses a column to a rail", hidesAColumnToARail);
  it("shows a column again from its rail", showsAColumnAgain);
  it("refuses to hide the last column", refusesToHideTheLastColumn);
});
