export type PortfolioAddress = { kind: "list" } | { kind: "one"; name: string };

const PORTFOLIO_HREF = "#/portfolio";

function decoded(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function readPortfolioAddress(hash: string): PortfolioAddress | null {
  const match = /^#\/portfolio(?:\/([^/]*))?$/.exec(hash);
  if (match === null) return null;
  const name = match[1] ?? "";
  return name === "" ? { kind: "list" } : { kind: "one", name: decoded(name) };
}

export function portfolioHash(name?: string): string {
  return name === undefined ? PORTFOLIO_HREF : `${PORTFOLIO_HREF}/${encodeURIComponent(name)}`;
}
