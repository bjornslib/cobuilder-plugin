import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { DesignRecords } from "@/data/bundle";
import type { RecordIndex } from "@/data/types";
import { loadModule } from "@/data/testSupport/portfolio/load";
import { PAGE_DESIGN_IDS, PAGE_DESIGNS, PAGE_INDEX, PAGE_NAME, PAGE_PORTFOLIO, PAGE_TITLE } from "@/data/testSupport/portfolio/page";
import { installAdrs } from "../testSupport/App/fixtures";
import { renderAt } from "../testSupport/App/render";
import { installJsdomStubs } from "../testSupport/jsdom";

const GH_ROW = { number: 41, headRefName: "claude/x", mergedAt: "2026-12-01T00:00:00Z" };
const WITH_PULLS = { ...PAGE_PORTFOLIO, unmatched_pull_requests: [GH_ROW] };

interface PageModel {
  unmatchedPullRequests: number[];
}
type ModelOf = (rows: { portfolios: unknown[] }, designIds: ReadonlySet<string>, name: string) => PageModel | null;

beforeAll(installJsdomStubs);
beforeEach(() => {
  window.INDEX = { ...PAGE_INDEX, entities: { ...PAGE_INDEX.entities, portfolio: [WITH_PULLS] } as unknown as RecordIndex["entities"] };
  window.DESIGNS = PAGE_DESIGNS as DesignRecords;
  installAdrs();
});
afterEach(cleanup);

async function givesTheNumberOfEachGhRow() {
  const module = await loadModule<{ portfolioPageModelOf?: ModelOf }>("shell/portfolio/portfolioModel");
  const model = (module.portfolioPageModelOf as ModelOf)({ portfolios: [WITH_PULLS] }, PAGE_DESIGN_IDS, PAGE_NAME);
  expect(model?.unmatchedPullRequests).toEqual([41]);
}

async function showsTheNumberOnThePage() {
  renderAt(`#/portfolio/${PAGE_NAME}`);
  await waitFor(() => expect(screen.queryByRole("heading", { level: 1, name: PAGE_TITLE })).not.toBeNull());
  const text = document.body.textContent ?? "";
  expect(text).toContain("#41");
  expect(text).not.toContain("[object Object]");
}

describe("the unmatched pull requests of a portfolio page", () => {
  it("gives the number of each gh row", givesTheNumberOfEachGhRow);
  it("shows the number of each gh row on the page", showsTheNumberOnThePage);
});
