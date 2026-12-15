import type { PortfolioRows } from "@/data/portfolio";
import type { PortfolioEntity, SliceState } from "@/data/types";

import { portfolioHash, type PortfolioAddress } from "./address";

export interface PortfolioListRow {
  name: string;
  title: string;
  outcome: string;
  status: "ok" | "invalid";
  /** The reason an invalid portfolio gives, or null. */
  reason: string | null;
  href: string;
  counts: Record<SliceState, number> | null;
}

export interface PortfolioListModel {
  rows: PortfolioListRow[];
  emptyReason: string | null;
}

export const EMPTY_REASON = "No portfolio file exists in docs/architecture/portfolios.";

function listRowOf(portfolio: PortfolioEntity): PortfolioListRow {
  const valid = portfolio.status === "ok";
  return {
    name: portfolio.name,
    title: portfolio.title,
    outcome: portfolio.outcome,
    status: portfolio.status,
    reason: valid ? null : (portfolio.reason ?? null),
    href: portfolioHash(portfolio.name),
    counts: valid ? (portfolio.totals?.slices ?? null) : null,
  };
}

export function portfolioListModelOf(rows: PortfolioRows): PortfolioListModel {
  return {
    rows: rows.portfolios.map(listRowOf),
    emptyReason: rows.portfolios.length === 0 ? EMPTY_REASON : null,
  };
}

/** The name that an address asks for and the index lacks, or null. */
export function unknownPortfolioOf(rows: PortfolioRows, address: PortfolioAddress): string | null {
  if (address.kind === "list") return null;
  return rows.portfolios.some((portfolio) => portfolio.name === address.name) ? null : address.name;
}
