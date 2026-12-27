import { describe, expect, it } from "vitest";

import { loadModule } from "@/data/testSupport/portfolio/load";

type Address = { kind: "list" } | { kind: "one"; name: string };
interface AddressModule {
  readPortfolioAddress: (hash: string) => Address | null;
  portfolioHash: (name?: string) => string;
}

const address = () => loadModule<AddressModule>("shell/portfolio/address");
const NOT_PORTFOLIO = ["", "#", "#/", "#/board", "#/board?portfolio=awams-pov", "#/beta/intent", "#/portfolios", "#/portfolio-x", "#/beta/portfolio"];

async function readsOf(hash: string) {
  return (await address()).readPortfolioAddress(hash);
}

async function writesTheList() {
  expect((await address()).portfolioHash()).toBe("#/portfolio");
}

async function writesOne() {
  expect((await address()).portfolioHash("awams-pov")).toBe("#/portfolio/awams-pov");
}

async function roundTripsBoth() {
  const { portfolioHash } = await address();
  expect(await readsOf(portfolioHash())).toEqual({ kind: "list" });
  expect(await readsOf(portfolioHash("awams-pov"))).toEqual({ kind: "one", name: "awams-pov" });
}

async function roundTripsASpace() {
  const { portfolioHash } = await address();
  expect(portfolioHash("a b")).toBe("#/portfolio/a%20b");
  expect(await readsOf(portfolioHash("a b"))).toEqual({ kind: "one", name: "a b" });
}

async function readsNoneAsNull() {
  for (const hash of NOT_PORTFOLIO) {
    expect(await readsOf(hash), `the hash "${hash}"`).toBeNull();
  }
}

describe("writing the portfolio address", () => {
  it("writes the list as #/portfolio", writesTheList);
  it("writes one portfolio as #/portfolio/<name>", writesOne);
  it("round trips both addresses", roundTripsBoth);
  it("encodes a name with a space and round trips it", roundTripsASpace);
});

describe("reading the portfolio address", () => {
  it("reads #/portfolio as the list", async () => expect(await readsOf("#/portfolio")).toEqual({ kind: "list" }));
  it("reads #/portfolio/ as the list", async () => expect(await readsOf("#/portfolio/")).toEqual({ kind: "list" }));
  it("reads #/portfolio/<name> as one portfolio", async () => expect(await readsOf("#/portfolio/awams-pov")).toEqual({ kind: "one", name: "awams-pov" }));
  it("decodes a name with a space: #/portfolio/a%20b", async () => expect(await readsOf("#/portfolio/a%20b")).toEqual({ kind: "one", name: "a b" }));
  it("reads a longer path as null, so it falls to the work route", async () => expect(await readsOf("#/portfolio/a/b")).toBeNull());
  it("reads a hash that is not a portfolio address as null", readsNoneAsNull);
});
