import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { renderAt } from "../testSupport/App/render";
import { installJsdomStubs } from "../testSupport/jsdom";
import { boardColumn, found } from "../testSupport/board/queries";
import { FIVE_COLUMN_INDEX, INVALID_NAME, INVALID_REASON } from "../testSupport/portfolio/board";
import { use } from "../testSupport/portfolio/boardQueries";

const UNKNOWN = "no-such-portfolio";

beforeAll(installJsdomStubs);
beforeEach(() => use(FIVE_COLUMN_INDEX));
afterEach(cleanup);

const noticeOf = () => screen.queryAllByRole("status").find((one) => (one.textContent ?? "").includes(UNKNOWN)) ?? null;

async function showsTheProgramBoardWithANotice() {
  renderAt(`#/board?portfolio=${UNKNOWN}`);
  const notice = await found(noticeOf, "a notice that names the value");
  expect(notice.getAttribute("aria-live")).toBe("polite");
  expect(within(notice).queryByRole("button", { name: "Close" })).not.toBeNull();
  expect(screen.queryByRole("region", { name: /^Ready to build\b/ }), "the program board shows").not.toBeNull();
  expect(boardColumn("Cut"), "no scoped column shows").toBeNull();
}

async function closesTheNoticeAndTheValue() {
  renderAt(`#/board?portfolio=${UNKNOWN}`);
  const notice = await found(noticeOf, "the notice");
  fireEvent.click(within(notice).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(noticeOf(), "Close removes the notice").toBeNull());
  expect(window.location.hash).toBe("#/board");
}

async function showsTheReasonOfAnInvalidPortfolio() {
  renderAt(`#/board?portfolio=${INVALID_NAME}`);
  await found(() => (document.body.textContent?.includes(INVALID_REASON) ? document.body : null), "the reason shows");
  expect(boardColumn("Planned"), "the reason replaces the columns").toBeNull();
  expect(boardColumn("Cut")).toBeNull();
}

describe("the notices of the scoped board", () => {
  it("shows the program board with a notice that names an unknown portfolio", showsTheProgramBoardWithANotice);
  it("closes the notice and removes the value", closesTheNoticeAndTheValue);
  it("shows the reason of an invalid portfolio in place of the columns", showsTheReasonOfAnInvalidPortfolio);
});
