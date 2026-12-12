import { describe, expect, it } from "vitest";

import { readRoute, sliceTrailHref } from "./routes";

function readsTheSliceTrailAddress() {
  window.location.hash = "#/w/build/slice/12";
  expect(readRoute()).toMatchObject({ workId: "w", section: "build", sub: "slice", subId: "12", sliceN: null });
}

function roundTripsTheSliceTrailAddress() {
  expect(sliceTrailHref("w", 12)).toBe("#/w/build/slice/12");
  window.location.hash = sliceTrailHref("w", "12");
  expect(readRoute()).toMatchObject({ sub: "slice", subId: "12" });
}

describe("the slice trail address", () => {
  it("reads as the slice sub-view of Build", readsTheSliceTrailAddress);
  it("round-trips through the builder", roundTripsTheSliceTrailAddress);
});
