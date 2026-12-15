import { useMemo } from "react";

import { portfolioRowsOf, type PortfolioRows } from "@/data/portfolio";

import type { IndexLoad } from "../../hooks";
import type { PortfolioAddress } from "../../portfolio/address";
import { portfolioListModelOf, unknownPortfolioOf, type PortfolioListModel } from "../../portfolio/portfolioModel";

export interface PortfolioState {
  portfolioRows: PortfolioRows | null;
  portfolioList: PortfolioListModel | null;
  /** The name of an address that no portfolio of the index holds, or null. */
  unknownPortfolio: string | null;
}

export function usePortfolioModel(load: IndexLoad, address: PortfolioAddress | null): PortfolioState {
  const portfolioRows = useMemo((): PortfolioRows | null => (load.state === "ready" ? portfolioRowsOf(load.index) : null), [load]);
  const portfolioList = useMemo(() => (portfolioRows !== null && address !== null ? portfolioListModelOf(portfolioRows) : null), [portfolioRows, address]);
  const unknownPortfolio = portfolioRows !== null && address !== null ? unknownPortfolioOf(portfolioRows, address) : null;
  return { portfolioRows, portfolioList, unknownPortfolio };
}
