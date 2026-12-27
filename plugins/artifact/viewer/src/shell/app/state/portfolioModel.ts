import { useMemo } from "react";

import { entitiesOf } from "@/data/bundle";
import { portfolioRowsOf, type PortfolioRows } from "@/data/portfolio";

import type { IndexLoad } from "../../hooks";
import type { PortfolioAddress } from "../../portfolio/address";
import { portfolioListModelOf, portfolioPageModelOf, unknownPortfolioOf, type PortfolioListModel, type PortfolioPageModel } from "../../portfolio/portfolioModel";

export interface PortfolioState {
  portfolioRows: PortfolioRows | null;
  portfolioList: PortfolioListModel | null;
  /** The page of the one portfolio that the address names, or null. */
  portfolioPage: PortfolioPageModel | null;
  /** The name of an address that no portfolio of the index holds, or null. */
  unknownPortfolio: string | null;
}

export function usePortfolioModel(load: IndexLoad, address: PortfolioAddress | null): PortfolioState {
  const portfolioRows = useMemo((): PortfolioRows | null => (load.state === "ready" ? portfolioRowsOf(load.index) : null), [load]);
  const portfolioList = useMemo(() => (portfolioRows !== null && address !== null ? portfolioListModelOf(portfolioRows) : null), [portfolioRows, address]);
  const portfolioPage = useMemo(() => {
    if (load.state !== "ready" || portfolioRows === null || address?.kind !== "one") return null;
    const designIds = new Set(entitiesOf(load.index).design.map((design) => design.id));
    return portfolioPageModelOf(portfolioRows, designIds, address.name);
  }, [load, portfolioRows, address]);
  const unknownPortfolio = portfolioRows !== null && address !== null ? unknownPortfolioOf(portfolioRows, address) : null;
  return { portfolioRows, portfolioList, portfolioPage, unknownPortfolio };
}
