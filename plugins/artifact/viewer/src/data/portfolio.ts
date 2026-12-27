import { entitiesOf } from "./bundle/entities";
import type { PortfolioEntity, RecordIndex } from "./types";

export interface PortfolioRows {
  portfolios: PortfolioEntity[];
}

/**
 * The one reader of the portfolio entity. An index with no `entities.portfolio`, such
 * as one built before schema 1.7, reads as no rows.
 */
export function portfolioRowsOf(index: RecordIndex): PortfolioRows {
  return { portfolios: entitiesOf(index).portfolio ?? [] };
}
