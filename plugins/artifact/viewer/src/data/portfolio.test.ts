import { describe, expect, it } from "vitest";

import type { RecordIndex } from "@/data/types";

import { loadModule } from "./testSupport/portfolio/load";
import { INVALID_PORTFOLIO, OK_PORTFOLIO, OLD_INDEX, PORTFOLIO_INDEX } from "./testSupport/portfolio";

interface Reader {
  portfolioRowsOf: (index: RecordIndex) => { portfolios: Array<{ name: string; status: string }> };
}

async function rowsOf(index: RecordIndex) {
  const { portfolioRowsOf } = await loadModule<Reader>("data/portfolio");
  return portfolioRowsOf(index);
}

async function readsRowsInOrder() {
  const rows = await rowsOf(PORTFOLIO_INDEX);
  expect(rows.portfolios.map((one) => one.name)).toEqual(["awams-pov", "legacy-sn"]);
}

async function handsOverTheEntity() {
  const rows = await rowsOf(PORTFOLIO_INDEX);
  expect(rows.portfolios[0]).toEqual(OK_PORTFOLIO);
  expect(rows.portfolios[1]).toEqual(INVALID_PORTFOLIO);
}

async function givesNoRowsWithoutTheKey() {
  expect("portfolio" in OLD_INDEX.entities).toBe(false);
  expect(await rowsOf(OLD_INDEX)).toEqual({ portfolios: [] });
}

async function givesNoRowsForSchema16() {
  expect(OLD_INDEX.schema_version).toBe("1.6");
  expect((await rowsOf(OLD_INDEX)).portfolios).toHaveLength(0);
}

async function givesNoRowsWithoutEntities() {
  const bare = { ...OLD_INDEX, entities: undefined } as unknown as RecordIndex;
  expect(await rowsOf(bare)).toEqual({ portfolios: [] });
}

describe("portfolioRowsOf", () => {
  it("reads one row for each portfolio of the index, in the order of the entity", readsRowsInOrder);
  it("hands over the entity as the index holds it", handsOverTheEntity);
  it("gives no rows for an index with no entities.portfolio and throws nothing", givesNoRowsWithoutTheKey);
  it("gives no rows for an index of schema 1.6", givesNoRowsForSchema16);
  it("gives no rows for an index whose entities are missing", givesNoRowsWithoutEntities);
});
